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
 * @fileOverview Defines the User prototype.
 */

markgettext('Account');
markgettext('account');

this.handleMetadata('accepted');
this.handleMetadata('deleted');
this.handleMetadata('deletedBy');
this.handleMetadata('export', function() {
  return (session.user && this._id === session.user._id) || User.require(User.PRIVILEGED);
});
this.handleMetadata('exportError', function() {
  return (session.user && this._id === session.user._id) || User.require(User.PRIVILEGED);
});
this.handleMetadata('hash');
this.handleMetadata('job', function() {
  return (session.user && this._id === session.user._id) || User.require(User.PRIVILEGED);
});
// Notes are written by administrators about the account
this.handleMetadata('notes', function() {
  return User.require(User.PRIVILEGED);
});
// The dates of the warning because of inactivity and of the deletion it announced
['notified', 'deletionDate'].forEach(function(name) {
  this.handleMetadata(name, function() {
    return (session.user && this._id === session.user._id) || User.require(User.PRIVILEGED);
  });
}, this);
this.handleMetadata('salt');
this.handleMetadata('url');

disableMacro(User, 'hash');
disableMacro(User, 'salt');

/** @constant */
User.COOKIE = getProperty('userCookie', 'antvilleUser');

/** @constant */
User.HASHCOOKIE = getProperty('hashCookie', 'antvilleHash');

/**
 * @param {Object} data
 * @returns {User}
 */
User.add = function(data) {
  HopObject.confirmConstructor(this);
  var user = new User;
  var now = new Date;
  user.map({
    created: now,
    modified: now,
    accessed: now,
    email: data.email,
    hash: data.hash,
    name: data.name,
    salt: session.data.token,
    status: User.REGULAR,
    url: data.url
  });
  root.users.add(user);
  return user;
}

/**
 * Removes the data and the content of an account; the account itself stays to prevent others from using its name.
 * Sites without any other owner are removed completely. On other sites, content others depend on
 * is emptied and stays as a placeholder.
 * @throws {Error} If some of the content could not be removed; the account needs to be processed again then
 * @see HopObject#leavePlaceholder
 */
User.remove = function() {
  if (this.constructor !== User) return;

  // Without a role the account was not deleted by its owner
  const role = this.deletedBy || HopObject.MANAGEMENT;
  let failures = 0;

  // The site was removed, but not all of its content, so there is nobody left who could depend on it
  const removeOrphan = item => {
    const itemId = item._id;
    const type = item.constructor.name;
    item.deleteMetadata();
    // Helma cannot remove an object if its cached children do not exist any more, so they come last
    item.remove();
    if (type === 'Poll') {
      sql.execute('delete from vote where poll_id = $0', itemId);
      sql.execute('delete from choice where poll_id = $0', itemId);
    }
    sql.execute("delete from tag_hub where tagged_type = '$0' and tagged_id = $1", type, itemId);
  };

  const removeContent = (Prototype, table, filter) => {
    const ids = [];
    // Start with the most recent content, so replies are removed before the comments they belong to
    sql.retrieve('select id from $0 where creator_id = $1' + (filter ? ' and ' + filter : '') + ' order by id desc', table, id);
    sql.traverse(function() {
      ids.push(this.id);
    });
    app.log('Removing ' + ids.length + ' items of type ' + Prototype.name + ' from account #' + id);
    ids.forEach((itemId, index) => {
      const item = Prototype.getById(itemId);
      // Removing a placeholder would also remove the content of others
      const isOrphan = item && !(Prototype === Image ? item.parent : item.site);
      if (item && (isOrphan || !item.isDeleted())) {
        try {
          if (!isOrphan) {
            Prototype.remove.call(item, null, role);
          } else {
            removeOrphan(item);
          }
        } catch (ex) {
          // A single broken item must not keep all the others from being removed
          failures += 1;
          app.logger.error('Failed to remove ' + Prototype.name + ' #' + itemId + ' due to ' + ex);
        }
      }
      if (index % 100 === 99) {
        res.commit();
      }
    });
    res.commit();
  };

  // Only the largest tables have an index for modifiers, so this should only happen once for each
  const resetModifier = table => {
    sql.execute('update $0 set modifier_id = creator_id where modifier_id = $1', table, id);
  };

  // Nothing may fail silently, because the account counts as completely deleted at the end
  const sql = new Sql({strict: true});
  const id = this._id;

  // The collection of owners could still contain accounts which were removed right before this one
  const getNewCreator = site => {
    if (!site) return null;
    let ownerId = null;
    const query = new Sql({strict: true});
    query.retrieve("select account.id from membership join account on account.id = membership.creator_id where membership.role = 'owner' and membership.site_id = $0 and account.id <> $1 order by account.name limit 1", site._id, id);
    query.traverse(function() {
      ownerId = this.id;
    });
    return ownerId ? User.getById(ownerId) : null;
  };

  app.log('Removing data from account #' + id);

  // The role and the job are still needed if something fails
  const neededMetadata = ['deletedBy', 'job'];

  try {
    Exporter.removeArchive(this.export);
  } catch (ex) {
    // Otherwise, the archive could not be found next time
    neededMetadata.push('export');
    failures += 1;
    app.logger.error('Failed to remove the archive of account #' + id + ' due to ' + ex);
  }

  // Personal data goes first
  this.email = String.EMPTY;
  this.accessed = null;
  this.metadata.list().forEach(item => {
    if (!neededMetadata.includes(String(item.name))) {
      this.deleteMetadata(item.name);
    }
  });
  res.commit();

  // Remove sites
  const remainingSites = [0];
  const ownedSites = [];
  sql.retrieve("select site_id from membership where role = 'owner' and creator_id = $0", id);
  sql.traverse(function() {
    ownedSites.push(this.site_id);
  });
  ownedSites.forEach(siteId => {
    const site = Site.getById(siteId);
    if (site && !getNewCreator(site)) {
      // Delegate deletion of Sites which user is the only owner of
      try {
        Site.remove.call(site);
        res.commit();
      } catch (ex) {
        remainingSites.push(siteId);
        failures += 1;
        app.logger.error('Failed to remove site #' + siteId + ' due to ' + ex);
      }
    }
  });

  // Re-assign site creators and modifiers
  sql.retrieve('select id from site where creator_id = $0', id);
  sql.traverse(function() {
    const site = Site.getById(this.id);
    const creator = getNewCreator(site);
    if (!creator) return;
    sql.execute('update site set creator_id = $0 where id = $1', creator._id, this.id);
  });
  resetModifier('site');

  // Remove and re-assign memberships, except the ones needed for removing the remaining sites next time
  sql.execute('delete from membership where creator_id = $0 and site_id not in ($1)', id, remainingSites.join());
  resetModifier('membership');

  // Votes contain the name of the account
  this.votes.list().forEach(vote => vote.remove());
  res.commit();

  // Remove content on the sites of others
  removeContent(Comment, 'content', "prototype = 'Comment'");
  removeContent(Story, 'content', "prototype = 'Story'");
  resetModifier('content');
  removeContent(Poll, 'poll');
  resetModifier('poll');
  removeContent(File, 'file');
  resetModifier('file');
  removeContent(Image, 'image', "parent_type = 'Site'");

  // The same applies to layouts, skins and images of sites or layouts which do not exist any more
  const orphanedLayouts = 'creator_id = $0 and site_id not in (select id from site)';
  sql.execute("delete from metadata where parent_type = 'Layout' and parent_id in (select id from layout where " + orphanedLayouts + ')', id);
  sql.execute('delete from layout where ' + orphanedLayouts, id);
  sql.execute('delete from skin where creator_id = $0 and layout_id not in (select id from layout)', id);
  const orphans = "creator_id = $0 and parent_type = 'Layout' and parent_id not in (select id from layout)";
  sql.execute("delete from metadata where parent_type = 'Image' and parent_id in (select id from image where " + orphans + ')', id);
  sql.execute('delete from image where ' + orphans, id);

  // Re-assign layout images
  sql.retrieve("select id from image where creator_id = $0 and parent_type = 'Layout'", id);
  sql.traverse(function() {
    const image = Image.getById(this.id);
    if (!image || !image.parent) return;
    // Instead of deleting, assign layout images to another site owner
    app.log('Assigning new creator: layout image #' + this.id);
    const creator = getNewCreator(image.parent.site);
    if (!creator) return;
    sql.execute('update image set creator_id = $0 where id = $1', creator._id, this.id);
  });
  resetModifier('image');

  // Remove and re-assign skins
  sql.retrieve('select id from skin where creator_id = $0', id);
  sql.traverse(function() {
    // Instead of deleting, assign skins to another site owner
    app.log('Assigning new creator: skin #' + this.id);
    const skin = Skin.getById(this.id);
    const creator = getNewCreator(skin && skin.layout && skin.layout.site);
    if (!creator) return;
    sql.execute('update skin set creator_id = $0 where id = $1', creator._id, this.id);
  });
  resetModifier('skin');

  // Remove and re-assign layouts
  sql.retrieve('select id from layout where creator_id = $0', id);
  sql.traverse(function() {
    // Instead of deleting, assign layouts to another site owner
    app.log('Assigning new creator: layout #' + this.id);
    const layout = Layout.getById(this.id);
    const creator = getNewCreator(layout && layout.site);
    if (!creator) return;
    sql.execute('update layout set creator_id = $0 where id = $1', creator._id, this.id);
  });
  resetModifier('layout');

  if (failures > 0) {
    throw Error('Could not remove ' + failures + ' items of account #' + id);
  }

  this.deleteMetadata();
  this.deleted = new Date();
  return User.require(User.PRIVILEGED) ? this.href('edit') : root.href();
};

/**
 *
 * @param {String} name
 * @returns {User}
 */
User.getByName = function(name) {
  return root.users.get(name);
}

/**
 * @function
 * @returns {String[]}
 * @see defineConstants
 */
User.getStatus = defineConstants(User, markgettext('Deleted'), markgettext('Blocked'), markgettext('Regular'), markgettext('Trusted'), markgettext('Privileged'));

/**
 * @returns {String}
 */
User.getSalt = function() {
  var salt = java.lang.reflect.Array.newInstance(java.lang.Byte.TYPE, 8);
  var random = java.security.SecureRandom.getInstance('SHA1PRNG');
  random.nextBytes(salt);
  return new java.lang.String(java.util.Base64.getMimeEncoder().encode(salt), 'utf-8');
}

/**
 *
 * @param {Object} data
 * @throws {Error}
 * @returns {User}
 */
User.register = function(data) {
  if (!data.name) {
    throw Error(gettext('Please enter a username.'));
  }

  data.name = data.name.trim();
  if (data.name.length > 30) {
    throw Error(gettext('Sorry, the username you entered is too long. Please choose a shorter one.'));
  } else if (data.name !== stripTags(data.name) || NAMEPATTERN.test(data.name)) {
    throw Error(gettext('Please avoid special characters or HTML code in the name field.'));
  } else if (data.name !== root.users.getAccessName(data.name)) {
    throw Error(gettext('Sorry, the username you entered already exists. Please enter a different one.'));
  }

  data.email && (data.email = data.email.trim());
  if (!validateEmail(data.email)) {
    throw Error(gettext('Please enter a valid e-mail address'));
  }

  if (User.isBlacklisted(data)) {
    throw Error('Sequere pecuniam ad meliora.');
  }

  // Create hash from password for JavaScript-disabled browsers
  if (!data.hash) {
    if (!data.password) {
      throw Error(gettext('Could not verify your password. Please repeat your input.'))
    }
    data.hash = (data.password + session.data.token).md5();
  }

  var user = User.add(data);
  // grant trust and sysadmin-rights if there's no sysadmin 'til now
  if (root.admins.size() < 1) {
    user.status = User.PRIVILEGED;
  }
  if (User.isLoginAllowed(user)) {
    session.login(user);
  }
  return user;
}

/**
 *
 * @param {Object} data
 * @returns {Boolean}
 */
User.isBlacklisted = function(data) {
  if (getProperty('enableBlacklistChecks') !== 'true') return false;

  var url, mime;
  var key = getProperty('botscout.apikey');
  var email = encodeURIComponent(data.email);
  var ip = encodeURIComponent(data.http_remotehost);

  if (key) {
    url = ['http://botscout.com/test/?multi', '&key=', key, '&mail=', email, '&ip=', ip];

    try {
      mime = getURL(url.join(String.EMPTY));
      if (mime && mime.text && mime.text.startsWith('Y')) {
        return true;
      }
    } catch (ex) {
      app.log('Exception while trying to check blacklist URL ' + url);
      app.log(ex);
    }
  }

  // We only get here if botscout.com does not already blacklist the ip or email address
  url = ['http://www.stopforumspam.com/api?f=json', '&email=', email];

  if (ip.match(/^(?:\d{1,3}\.){3}\d{1,3}$/)) url.push('&ip=', ip);

  try {
    mime = getURL(url.join(String.EMPTY));
  } catch (ex) {
    app.log('Exception while trying to check blacklist URL ' + url);
    app.log(ex);
  }

  if (mime && mime.content) {
    var result = JSON.parse(new java.lang.String(mime.content));
    if (result.success) {
      return !!(result.email.appears || (result.ip && result.ip.appears));
    }
  }

  return false;
};

/**
 *
 */
User.autoLogin = function() {
  if (session.user) {
    return;
  }

  var name = req.cookies[User.COOKIE];
  var hash = req.cookies[User.HASHCOOKIE];

  if (name && hash) {
    var user = User.getByName(name);
    if (user && User.isLoginAllowed(user) && User.getAutoLoginHash(user.hash) === hash) {
      session.login(user);
      user.touch();
      res.message = gettext('Welcome to {0}, {1}. Have fun!', res.handlers.site.title, user.name);
      return;
    }
  }

  // Cross-site fallback for the Formica bookmarklet (static/formica.html),
  // which cannot rely on the cookies above since it always runs as a
  // top-level document on the root install's domain, not the target site's.
  var bearerUser = User.verifyBearerToken(req.data.antvilleBearer);
  if (bearerUser) {
    session.login(bearerUser);
    bearerUser.touch();
  }
  return;
}

/** @constant */
User.BEARER_TTL = 60; // seconds a Formica bearer token stays valid
User.RESET_TOKEN_TTL = 24 * 60 * 60; // seconds a password reset token stays valid

/**
 * Issues a short-lived bearer token proving `user` is logged in, scoped to
 * `site`, for use by the Formica bookmarklet's cross-site requests (see
 * static/formica.html and Root.prototype.bearer_action). Binding the digest
 * to `site` means a token minted for one site cannot be replayed against
 * another, even though minting always happens on the root install's domain.
 * @param {User} user
 * @param {String} site
 * @returns {Object}
 */
User.getBearerToken = function(user, site) {
  var token = User.getSalt();
  var expires = Date.now() + User.BEARER_TTL * 1000;
  return {
    name: user.name,
    token: token,
    expires: expires,
    digest: user.getDigest(token + expires + site)
  };
}

/**
 * Verifies a JSON-encoded bearer token produced by getBearerToken(), scoped
 * to the site currently handling the request.
 * @param {String} raw
 * @returns {User} the authenticated user, or null
 */
User.verifyBearerToken = function(raw) {
  if (!raw) return null;
  var data;
  try {
    data = JSON.parse(raw);
  } catch (ex) {
    return null;
  }
  if (!data || !data.name || !data.token || !data.expires || !data.digest) return null;
  if (Date.now() > Number(data.expires)) return null;
  var user = User.getByName(data.name);
  if (!user) return null;
  var site = res.handlers.site.href();
  if (user.getDigest(data.token + data.expires + site) !== data.digest) return null;
  if (!User.isLoginAllowed(user)) return null;
  return user;
}

User.getAutoLoginHash = function(salt) {
  const ip = req.getHeader("X-Forwarded-For") || req.data.http_remotehost;
  return (salt + ip.replace(/[0-9a-fA-F]+$/, "")).md5();
}

/**
 * Checks if the login scope of the installation allows an account to log in.
 * Needs to be called before every `session.login()`.
 * @param {User} user
 * @returns {Boolean}
 */
User.isLoginAllowed = function(user) {
  // Deleted accounts rank above regular ones, so the scope alone does not exclude them.
  // A missing hash could be guessed, e.g. if an account was restored after it was emptied
  return Boolean(user.hash) && user.status !== User.DELETED &&
      User.require(root.loginScope || Admin.PRIVILEGED, user);
}

/**
 *
 * @param {Object} data
 * @returns {User}
 */
User.login = function(data) {
  var user = User.getByName(data.name);
  var digest = data.digest;

  if (!user) {
    throw Error(gettext('Unfortunately, your login failed. Maybe a typo?'));
  }

  // Calculate digest for JavaScript-disabled browsers
  if (!digest) {
    app.logger.warn('Received clear text password from ' + req.data.http_referer);
    digest = ((data.password + user.salt).md5() + session.data.token).md5();
  }

  // Check if login is correct
  if (digest !== user.getDigest(session.data.token)) {
    throw Error(gettext('Unfortunately, your login failed. Maybe a typo?'))
  }

  if (!User.isLoginAllowed(user)) {
    throw Error(gettext('Sorry, logging in is currently not possible.'));
  }

  if (data.remember) {
    // Set long running cookies for automatic login
    res.setCookie(User.COOKIE, user.name, 365);
    res.setCookie(User.HASHCOOKIE, User.getAutoLoginHash(user.hash), 365);
  }

  user.touch();
  session.login(user);
  return user;
}

/**
 *
 */
User.logout = function() {
  session.logout();
  res.unsetCookie(User.COOKIE);
  res.unsetCookie(User.HASHCOOKIE);
  Layout.sandbox(false);
  User.getLocation();
  return;
}

/**
 *
 * @param {String} requiredStatus
 * @returns {Boolean}
 */
User.require = function(requiredStatus, user) {
  if (!user) user = session.user;
  var status = [User.BLOCKED, User.REGULAR, User.DELETED, User.TRUSTED, User.PRIVILEGED];
  if (requiredStatus && user) {
    return status.indexOf(user.status) >= status.indexOf(requiredStatus);
  }
  return false;
}

/**
 * @returns {String}
 */
User.getCurrentStatus = function() {
  if (session.user) {
    return session.user.status;
  }
  return null;
}

/**
 * @returns {Membership}
 */
User.getMembership = function() {
  var membership;
  if (session.user) {
    membership = Membership.getByName(session.user.name);
  }
  HopObject.confirmConstructor(Membership);
  return membership || new Membership();
};

User.prototype.getMembership = function () {
  var membership = Membership.getByName(this.name);
  if (!membership) {
    HopObject.confirmConstructor(Membership);
    membership = new Membership();
    var site = res.handlers.site;
    // FIXME: Should we do this also for stories, images etc.?
    membership.comments.subnodeRelation = "where prototype = 'Comment' and status <> 'deleted' and site_id = " + site._id + " and creator_id = " + this._id + " order by created desc";
  }
  return membership;
};

/**
 *
 * @param {String} url
 */
User.setLocation = function(url) {
  session.data.location = url || req.data.http_referer;
  //app.debug('Pushed location ' + session.data.location);
  return;
}

/**
 * @returns {String}
 */
User.getLocation = function() {
  var url = session.data.location;
  delete session.data.location;
  //app.debug('Popped location ' + url);
  return url;
}

/**
 * Rename a user account.
 * @param {String} currentName The current name of the user account.
 * @param {String} newName The desired name of the user account.
 */
User.rename = function(currentName, newName) {
  var user = User.getByName(currentName);
  if (user) {
    if (user.name === newName) {
      return newName;
    }
    user.name = root.users.getAccessName(newName);
    return user.name;
  }
  return currentName;
}

/**
 * A User object represents a login to Antville.
 * @name User
 * @constructor
 * @extends HopObject
 * @property {Membership[]} _children
 * @property {Date} created
 * @property {Comment[]} comments
 * @property {String} email
 * @property {File[]} files
 * @property {String} hash
 * @property {Image[]} images
 * @property {Membership[]} memberships
 * @property {Metadata} metadata
 * @property {Date} modified
 * @property {String} name
 * @property {String} salt
 * @property {Site[]} sites
 * @property {Membership[]} subscriptions
 * @property {String} status
 * @property {Story[]} stories
 * @property {String} url
 * @extends HopObject
 */
User.prototype.constructor = function(data) {
  HopObject.confirmConstructor(User);
  return this;
}

/**
 *
 */
User.prototype.onLogout = function() { /* ... */ }

/**
 * Accounts are edited by administrators and by the account itself.
 * @param {String} name
 * @returns {Boolean}
 */
User.prototype.mayReadFormValues = function(name) {
  if (isSecretProperty(name) || !this.mayReadMetadata(name)) {
    return false;
  }
  return (session.user && this._id === session.user._id) || User.require(User.PRIVILEGED);
}

/**
 *
 * @param {String} action
 * @returns {Boolean}
 */
User.prototype.getPermission = function(action) {
  switch (action) {
    case 'delete':
    return this.status !== User.PRIVILEGED && this.status !== User.DELETED;

    default:
    return User.require(User.PRIVILEGED);
  }
}

User.prototype.edit_action = function () {
  if (!res.handlers.context) res.handlers.context = this;

  if (req.postParams.save) {
    try {
      this.update(req.postParams);
      res.message = gettext('The changes were saved successfully.');
      res.redirect(res.handlers.context.href(req.action));
    } catch (err) {
      res.message = err.toString();
    }
  }

  session.data.token = User.getSalt();
  session.data.salt = this.salt;

  res.data.title = this.name;
  res.data.body = this.renderSkinAsString('$User#edit');
  res.handlers.site.renderSkin('Site#page');
};

User.prototype.block_action = function () {
  this.status = User.BLOCKED;
  res.redirect(req.data.http_referer);
};

User.prototype.export_action = function() {
  if (!res.handlers.context) res.handlers.context = this;

  const data = req.postParams;
  const param = {};
  const href = res.handlers.context.href(req.action);
  let job = new Admin.Job(this.job || {});

  if (data.submit === 'export') {
    try {
      if (job.method && job.method !== 'export') {
        throw Error(gettext('There is already another job queued for this account: {0}', job.method));
      }
      this.job = Admin.queue(this, 'export');
      this.exportError = null;
      res.message = gettext('The account is queued for export.');
    } catch (ex) {
      res.message = ex.toString();
      app.log(res.message);
    }
    res.redirect(href);
  } else if (data.submit === 'cancel') {
    this.job = job.remove();
    res.redirect(href);
  }

  if (job.method === 'export') {
    param.status = gettext('The account data will be available for download from here within the next days.');
  } else if (this.exportError) {
    param.error = gettext('The export failed: {0}', this.exportError);
  }

  res.data.title = 'Export Account ' + this.name;
  res.data.body = this.renderSkinAsString('$User#export', param);
  res.handlers.site.renderSkin('Site#page');
};

User.prototype.timeline_action = function() {
  if (!res.handlers.context) res.handlers.context = this;

  const collection = [];
  const sql = new Sql();
  const page = req.queryParams.page;
  const pageSize = 25;
  const offset = (req.data.page || 0) * pageSize;
  let count = 0;

  sql.retrieve("select (select count(*) from content where creator_id = $0) + (select count(*) from image where creator_id = $0) + (select count(*) from file where creator_id = $0) + (select count(*) from poll where creator_id = $0) as count", this._id);

  sql.traverse(function() {
    count = this.count;
  });

  // MySQL needs the limit parameter -> https://stackoverflow.com/questions/255517/mysql-offset-infinite-rows
  sql.retrieve("select created, id, 'Story' as prototype from content where creator_id = $0 union select created, id, 'Image' as prototype from image where creator_id = $0 union select created, id, 'File' as prototype from file where creator_id = $0 union select created, id, 'Poll' as prototype from poll where creator_id = $0 order by created desc limit $1 offset $2", this._id, pageSize, offset);

  sql.traverse(function() {
    const object = HopObject.getById(this.id, this.prototype);
    collection.push(object);
  });

  res.data.list = renderList(collection, this.renderTimelineItem, null, page);
  res.data.pager = renderPager(count, this.href(req.action), pageSize, page);
  res.data.title = gettext('Timeline');
  res.data.body = this.renderSkinAsString('$User#timeline');
  res.handlers.site.renderSkin('Site#page');
};

/**
 * Makes an account unusable and lets Admin.purgeAccounts() queue it for removal.
 * @param {String} role The role in which the account is deleted
 */
User.prototype.markAsDeleted = function(role) {
  // An empty hash could be guessed
  this.hash = String(java.util.UUID.randomUUID());
  this.status = User.DELETED;
  this.deleted = null;
  this.deletedBy = role;
  return;
};

User.prototype.delete_action = function() {
  if (!res.handlers.context) res.handlers.context = this;
  res.data.action = res.handlers.context.href(req.action);
  if (req.postParams.proceed) {
    this.markAsDeleted(this === session.user ? HopObject.AUTHOR : HopObject.MANAGEMENT);
    if (this.countContributions() < 1) {
      // If an account contains no content, delete it immediately
      HopObject.prototype.delete_action.call(this);
    } else {
      // Otherwise, queue for deletion
      res.message = gettext('The account {0} is being deleted.', this.name);
    }
    this.log(root, 'Deleted account ' + this.name);
    res.redirect(User.require(User.PRIVILEGED) ? res.handlers.context.href('edit') : root.href());
  } else {
    HopObject.prototype.delete_action.call(this);
  }
};

User.prototype.getConfirmText = function () {
  return gettext('You are about to delete the account {0}.', this.getTitle());
};

User.prototype.getConfirmExtra = function () {
  return this.renderSkinAsString('$User#delete');
};

User.prototype.renderTimelineItem = function(item) {
  Admin.prototype.renderActivity(item, '$Admin#timelineItem');
};

User.prototype.countContributions = function() {
  return [this.stories, this.images, this.files, this.polls, this.comments, this.votes].reduce((total, collection) => {
    return total + collection.size();
  }, 0);
};

/**
 *
 * @param {Object} data
 */
User.prototype.update = function(data) {
  if (!data.hash && data.password) {
    data.hash = (data.password + session.data.token).md5();
  }

  if (!(data.email = validateEmail(data.email))) {
    throw Error(gettext('Please enter a valid e-mail address'));
  }

  if (data.url && !(data.url = validateUrl(data.url))) {
    throw Error(gettext('Please enter a valid URL'));
  }

  if (this.getPermission('edit')) {
    if (this.status === User.PRIVILEGED && data.status !== User.PRIVILEGED && root.admins.count() < 2) {
      throw Error(gettext('You cannot revoke permissions from the only privileged account.'));
    }
    if (this.status === User.PRIVILEGED && data.status === User.DELETED) {
      throw Error(gettext('You cannot delete a privileged account.'));
    }

    // If the account is deleted once more, somebody else could be doing it
    if (this.status === User.DELETED && this.status !== data.status) {
      this.deletedBy = null;
    }

    // Remove the corresponding job if site deletion is cancelled
    if (this.job && this.status === User.DELETED && this.status !== data.status) {
      let job = new Admin.Job(this.job);
      if (job.method === 'remove') job.remove();
      this.deleted = null;
      this.created = new Date();
    }

    this.status = data.status;
    this.notes = data.notes;
  }

  // Change the password only after everything else has been validated
  if (data.hash) {
    this.hash = data.hash;
    this.salt = session.data.token;

    // A pending password reset link must not outlive a password change
    this.deleteMetadata('resetToken', 'resetTokenExpiry');
  }

  // A warning only counts for the address it was sent to
  if (this.notified && String(this.email || '') !== String(data.email)) {
    this.cancelPhaseOut();
  }

  this.email = data.email;
  this.url = data.url;
  if (this === session.user) this.touch();
  return this;
}

/**
 *
 */
User.prototype.touch = function() {
  this.modified = new Date;
  return;
}

/**
 *
 * @param {String} token
 * @returns {String}
 */
User.prototype.getDigest = function(token) {
  token || (token = String.EMPTY);
  return (this.hash + token).md5();
}

/**
 *
 * @param {String} name
 * @returns {Object}
 */
User.prototype.getFormOptions = function(name) {
  switch (name) {
    case 'status':
    return User.getStatus();
  }
}

/**
 * Remembers when the account was used the last time, but not more than once a day.
 * This includes every way of using it: logging in, visiting a site while being logged in,
 * using the API and resetting the password.
 */
User.prototype.recordAccess = function() {
  var now = new Date;
  if (!this.accessed || now - this.accessed >= Date.ONEDAY) {
    this.accessed = now;
  }
  // The account is not inactive any more
  if (this.notified) {
    this.cancelPhaseOut();
  }
  return;
};

/**
 * @param {String} password
 */
User.prototype.setPassword = function(password) {
  // There is no salt any more if the account was restored after it was emptied
  this.salt = User.getSalt();
  this.hash = (password + this.salt).md5();
  return;
};

/**
 * @returns {Boolean}
 */
User.prototype.hasEmail = function() {
  return Boolean(this.email && this.email.trim());
};

/**
 * Forgets the warning of an inactive account. If it is inactive again later, there is a new warning.
 */
User.prototype.cancelPhaseOut = function() {
  this.notified = null;
  this.deletionDate = null;
  this.deleteMetadata('wasMailed');
  return;
};

/**
 * Renders the date of the last access. It is only available for the account itself and for privileged users,
 * because it tells something about the habits of a person.
 * @param {Object} param
 * @param {String} format
 */
User.prototype.accessed_macro = function(param, format) {
  if (this.accessed && (this === session.user || User.require(User.PRIVILEGED))) {
    res.write(formatDate(this.accessed, param.format || format));
  }
  return;
};

/**
 * Enable <% user.email %> macro for privileged users only
 */
User.prototype.email_macro = function() {
  if (User.require(User.PRIVILEGED)) {
    res.write(this.email);
  }
  return;
}

/**
 *
 * @param {Object} param
 * @param {String} type
 */
User.prototype.list_macro = function(param, type) {
  switch (type) {
    case 'sites':
    var memberships = session.user.list();
    memberships.sort(function(a, b) {
      return b.site.modified - a.site.modified;
    });
    memberships.forEach(function(membership) {
      var site;
      if (site = membership.get('site')) {
        site.renderSkin('$Site#listItem');
      }
      return;
    });
  }
  return;
};

User.prototype.gravatar_macro = function () {
  res.write('https://secure.gravatar.com/avatar/');
  this.email && res.write(this.email.trim().toLowerCase().md5());
}
