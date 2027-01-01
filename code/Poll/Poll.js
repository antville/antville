// The Antville Project
// http://code.google.com/p/antville
//
// Copyright 2001–2014 by the Workers of Antville.
//
// Licensed under the Apache License, Version 2.0 (the ``License'');
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//   http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an ``AS IS'' BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

/**
 * @fileOverview Defines the Poll prototype
 */

markgettext('Poll');
markgettext('poll');

/**
 * @function
 * @param {String} ctor
 * @returns {String[]}
 * @see defineConstants
 */
Poll.getStatus = defineConstants(Poll, markgettext('closed'), markgettext('open'));

/**
 * @param {String} question
 */
Poll.add = function(data, site) {
  HopObject.confirmConstructor(Poll);
  var poll = new Poll;
  poll.creator = session.user;
  poll.created = new Date;
  poll.update(data);
  site.polls.add(poll);
  return poll;
}

/**
 * Removes the question, the choices and the votes of a poll. It stays as a placeholder because it could
 * be embedded anywhere; deleting the placeholder removes it completely.
 * @param {Object} [options] The submitted form data
 * @param {String} [role] The role of the user deleting the poll
 * @returns {String}
 * @see HopObject#leavePlaceholder
 */
Poll.remove = function(options, role) {
  if (this.constructor !== Poll) {
    return;
  }
  HopObject.remove.call(this);
  if (!this.isDeleted()) {
    this.question = null;
    this.closed = null;
    this.leavePlaceholder(role);
    return this.site.polls.href();
  }
  this.deleteMetadata();
  this.remove();
  return;
}

/**
 * @name Poll
 * @constructor
 * @param {String} question
 * @property {Choice[]} _children
 * @property {String} closed
 * @property {Date} created
 * @property {User} creator
 * @property {Date} modified
 * @property {User} modifier
 * @property {String} question
 * @property {Site} site
 * @property {String} status
 * @property {Vote[]} votes
 * @extends HopObject
 */
Poll.prototype.constructor = function() {
  HopObject.confirmConstructor(this);
  return this;
}

/**
 *
 * @param {String} action
 * @returns {Boolean}
 */
Poll.prototype.getPermission = function(action) {
  if (!this.site.getPermission('main')) {
    return false;
  }
  if (this.isDeleted()) {
    switch (action) {
      case '.':
      case 'main':
      case 'result':
      return true;

      case 'delete':
      return this.mayRemovePlaceholder();
    }
    return false;
  }
  switch (action) {
    case '.':
    case 'main':
    return !!session.user;
    case 'result':
    return true;
    case 'edit':
    case 'delete':
    case 'status':
    return this.creator === session.user ||
        Membership.require(Membership.MANAGER) ||
        User.require(User.PRIVILEGED);
  }
  return false;
}

/**
 *
 * @param {String} name
 * @returns {Object}
 */
Poll.prototype.getFormOptions = function(name) {
  switch (name) {
    case 'status':
    return Poll.getStatus();
  }
  return;
}

/**
 * Tells who has deleted the poll.
 */
Poll.prototype.renderDeletedPage = function() {
  res.status = 410; // Gone
  this.site.renderPage({
    title: this.getPlaceholderText(),
    body: this.renderSkinAsString('$Poll#deletedPage')
  });
  return;
};

Poll.prototype.main_action = function() {
  if (this.isDeleted()) {
    return this.renderDeletedPage();
  }
  if (this.status !== Poll.OPEN) {
    res.redirect(this.href('result'));
    return;
  }
  if (req.postParams.submit) {
    try {
      this.vote(req.postParams);
      res.message = gettext('Thanks, your vote was registered. You can change your mind until the poll is closed.');
      res.redirect(this.href('result'));
    } catch (ex) {
      res.message = ex;
      app.log(ex);
    }
  }
  res.data.action = this.href();
  res.data.title = gettext('Poll: {0}', this.question);
  res.data.body = this.renderSkinAsString('$Poll#main', {});
  this.site.renderSkin('Site#page');
  return;
}

/**
 *
 * @param {Object} data
 */
Poll.prototype.vote = function(data) {
	if (!data.choice) {
	  throw Error(gettext('You did not vote, yet. You can vote until the poll is closed.'));
	}
	var choice = this.get(data.choice);
	var vote = session.user && this.votes.get(session.user.name);
	if (vote) {
		vote.choice = choice;
		vote.modified = new Date;
	} else {
	  vote = Vote.add(choice, this);
	}
	return vote;
}

Poll.prototype.edit_action = function() {
  if (req.postParams.save) {
    try {
      this.update(req.postParams);
      res.message = gettext('The poll was updated successfully.');
      res.redirect(this.href(req.action));
    } catch (ex) {
      res.message = ex;
      app.log(ex);
    }
  }
  res.data.action = this.href(req.action);
  res.data.title = gettext('Edit Poll');
  res.data.body = this.renderSkinAsString('$Poll#edit');
  this.site.renderSkin('Site#page');
  return;
}

Poll.prototype.status_action = function () {
  this.status = (this.status === Poll.OPEN ? Poll.CLOSED : Poll.OPEN);
  if (this.status === Poll.CLOSED) {
    this.closed = new Date();
  }
  res.redirect(req.data.http_referer);
}

/**
 *
 * @param {Object} data
 */
Poll.prototype.update = function(data) {
  var choices = [];
  for (let title of data.title_array) {
    if (title = title.trim()) {
      choices.push(title);
    }
  }
  if (choices.length < 2 || !data.question) {
    throw Error(gettext('Please fill out the whole form to create a valid poll.'));
  }
  var size = this.size();
  // Update or remove choices
  for (var i=size-1; i>-1; i-=1) {
    var choice = this.get(i);
    var title = choices[i];
    if (title) {
      choice.title = title;
      choice.touch();
    } else {
      Choice.remove.call(choice);
    }
  }
  // Add new choices
  for (var i=size; i<choices.length; i+=1) {
    Choice.add(choices[i], this);
  }
  if (data.save === Poll.OPEN) {
    delete this.closed;
  } else if (this.status === Poll.OPEN) {
    this.closed = new Date;
  }
  this.status = data.save === Poll.OPEN ? Poll.OPEN : Poll.CLOSED;
  this.question = stripTags(data.question);
  this.touch();
  return;
}

Poll.prototype.result_action = function() {
  if (this.isDeleted()) {
    return this.renderDeletedPage();
  }
  res.data.title = gettext('Poll Results: {0}', this.question);
  res.data.body = this.renderSkinAsString('$Poll#results', {});
  this.site.renderSkin('Site#page');
  return;
}

/**
 * @returns {String} The text displayed instead of a deleted poll
 */
Poll.prototype.getPlaceholderText = function() {
  switch (this.getDeletedBy()) {
    case HopObject.AUTHOR:
      return gettext('This poll was removed by the author.');
    case HopObject.MODERATOR:
      return gettext('This poll was removed by a moderator.');
    case HopObject.MANAGEMENT:
      return gettext('This poll was removed by the management.');
    default:
      return gettext('This poll was removed.');
  }
};

/**
 * Writes the text displayed instead of a deleted poll.
 */
Poll.prototype.placeholder_macro = function() {
  if (this.isDeleted()) {
    res.write(this.getPlaceholderText());
  }
  return;
};

/**
 *
 */
Poll.prototype.creator_macro = function() {
  return this.isDeleted() ? null :
      HopObject.prototype.creator_macro.apply(this, arguments);
};

/**
 *
 */
Poll.prototype.modifier_macro = function() {
  return this.isDeleted() ? null :
      HopObject.prototype.modifier_macro.apply(this, arguments);
};

/**
 * @returns {String}
 */
Poll.prototype.getConfirmText = function() {
  return gettext('You are about to delete a poll by user {0}.',
      this.creator.name);
}

/**
 *
 * @param {Object} param
 * @param {String} action
 * @param {String} text
 * @see HopObject#link_macro
 */
Poll.prototype.link_macro = function(param, action, text) {
  switch (action) {
    case '.':
    case 'main':
    if (this.status === Poll.CLOSED) {
      action = 'result';
    }
    break;
  }
  return HopObject.prototype.link_macro.call(this, param, action, text);
}

Poll.prototype.getMacroHandler = function (name) {
  switch (name) {
    case 'site':
    return this.site;
  }
};

/**
 *
 * @param {Object} param
 * @param {String} name
 * @see HopObject#link_macro
 */
Poll.prototype.input_macro = function(param, name) {
  switch (name) {
    case 'choices':
    var index = 0;
    var add = function(choice) {
      index += 1;
      return choice.renderSkin('$Choice#edit', {index: index});
    };
    var choices;
    if (choices = req.postParams.title_array) {
      HopObject.confirmConstructor(Choice);
      choices.forEach(function(title) {
        return add(new Choice(title));
      });
    } else {
      this.forEach(function() {
        return add(this);
      });
    }
    // Always add one more empty choice which is only visible if JavaScript is disabled
    add(new Choice());
    return;
  }
  return HopObject.prototype.input_macro.apply(this, arguments);
}

/**
 *
 */
Poll.prototype.votes_macro = function() {
  return this.votes.size();
}

/**
 *
 * @param {Object} param
 * @param {String} format
 */
Poll.prototype.closed_macro = function(param, format) {
  if (this.status === Poll.CLOSED) {
    res.write(formatDate(this.closed, param.format || format));
  }
  return;
}
