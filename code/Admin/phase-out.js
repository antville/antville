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
 * @fileOverview Automatic deletion of accounts nobody has used for a long time.
 *
 * Every night, the owners of inactive accounts are warned by e-mail. If they do not use their account
 * within the grace period, it is deleted. An account is never deleted without a warning.
 */

/**
 * @function
 * @returns {String[]}
 * @see defineConstants
 */
Admin.getAccountPhaseOutModes = defineConstants(Admin, markgettext('Disabled'), markgettext('Without Content'), markgettext('All'));

/**
 * The maximum amount of warnings sent per night, because mail providers limit the amount of e-mails.
 * @constant
 */
Admin.MAXPHASEOUTMAILS = parseInt(getProperty('phaseOutMailLimit', 50), 10);

/**
 * Defines which accounts are affected. All of the conditions are part of the query, so accounts which are
 * not affected do not need to be loaded.
 *
 * Only regular accounts with an e-mail address are affected, but not privileged, trusted or blocked ones.
 * @param {String} mode
 * @param {Number} days The amount of days an account needs to be inactive
 * @returns {String} The part of the query following `from`
 */
Admin.getInactiveAccountsQuery = function(mode, days) {
  var date = new Date(Date.now() - days * Date.ONEDAY).format('yyyy-MM-dd HH:mm:ss');
  var query = ["account where account.status = 'regular'",
      "account.email is not null and account.email <> ''",
      "coalesce(account.accessed, account.modified) < '" + date + "'"];

  if (mode === Admin.WITHOUTCONTENT) {
    ['content', 'image', 'file', 'poll', 'vote', 'site', 'layout', 'skin'].forEach(function(table) {
      query.push('not exists (select 1 from ' + table + ' where ' + table + '.creator_id = account.id)');
    });
    query.push("not exists (select 1 from membership where membership.creator_id = account.id and membership.role = 'owner')");
  } else {
    var contentOfOthers = ['content', 'file', 'poll'].map(function(table) {
      return 'exists (select 1 from ' + table + ' where ' + table + '.site_id = site.id and ' + table + '.creator_id <> account.id)';
    });
    contentOfOthers.push("exists (select 1 from image where image.parent_type = 'Site' and image.parent_id = site.id and image.creator_id <> account.id)");

    // Deleting the only owner also deletes the site, including everything others have contributed.
    // Other owners only count if they are going to stay, because all of them could be inactive.
    var otherOwner = "exists (select 1 from membership as other join account as owner on owner.id = other.creator_id " +
        "where other.site_id = site.id and other.role = 'owner' and other.creator_id <> account.id and owner.status <> 'deleted' and " +
        "(owner.status <> 'regular' or coalesce(owner.accessed, owner.modified) >= '" + date + "'))";
    query.push("not exists (select 1 from membership join site on site.id = membership.site_id " +
        "where membership.creator_id = account.id and membership.role = 'owner' and (site.status = 'trusted' or (" +
        "not " + otherOwner + " and (" +
        contentOfOthers.join(' or ') + '))))');
  }
  return query.join(' and ');
};

/**
 * @param {String} mode
 * @param {Number} days The amount of days an account needs to be inactive
 * @returns {Number} The amount of affected accounts
 */
Admin.countInactiveAccounts = function(mode, days) {
  var count = 0;
  var sql = new Sql;
  sql.retrieve('select count(*) as total from ' + Admin.getInactiveAccountsQuery(mode, days));
  sql.traverse(function() {
    count = Number(this.total);
  });
  return count;
};

/**
 * @param {String} mode
 * @param {Number} days The amount of days an account needs to be inactive
 * @param {Number} limit The maximum amount of accounts
 * @param {Boolean} [isWarned] Only return accounts which were already warned (`true`) or not (`false`)
 * @returns {User[]} The affected accounts, starting with the one which was inactive for the longest time
 */
Admin.getInactiveAccounts = function(mode, days, limit, isWarned) {
  var query = 'select account.id from ' + Admin.getInactiveAccountsQuery(mode, days);
  if (isWarned !== undefined) {
    query += ' and ' + (isWarned ? '' : 'not ') + "exists (select 1 from metadata where metadata.parent_type = 'User' " +
        "and metadata.parent_id = account.id and metadata.name = 'notified')";
  }
  var ids = [];
  var sql = new Sql;
  sql.retrieve(query + ' order by coalesce(account.accessed, account.modified), account.id limit ' + Number(limit));
  sql.traverse(function() {
    ids.push(this.id);
  });
  return ids.map(function(id) {
    return User.getById(id);
  }).filter(Boolean);
};

/**
 * Warns the owners of inactive accounts, and deletes the accounts if the grace period is over.
 * This is called once per night.
 */
Admin.phaseOutAccounts = function() {
  var mode = root.accountPhaseOutMode;
  if (mode !== Admin.WITHOUTCONTENT && mode !== Admin.ALL) {
    return;
  }

  var days = parseInt(root.accountInactivityPeriod, 10);
  var gracePeriod = parseInt(root.accountGracePeriod, 10);
  if (!(days > 0) || !(gracePeriod > 0)) {
    app.logger.warn('Account phase-out needs an inactivity period and a grace period');
    return;
  }

  var warned = [];
  var sql = new Sql;
  sql.retrieve("select parent_id from metadata where parent_type = 'User' and name = 'notified'");
  sql.traverse(function() {
    warned.push(this.parent_id);
  });

  if (warned.length > 0) {
    var affected = {};
    Admin.getInactiveAccounts(mode, days, warned.length, true).forEach(function(user) {
      affected[user._id] = true;
    });
    warned.forEach(function(id) {
      var user = User.getById(id);
      if (!user) {
        return;
      }
      if (!affected[user._id]) {
        // The settings or the account have changed, so there needs to be a new warning next time
        user.notified = null;
      } else if (Date.now() - user.notified > gracePeriod * Date.ONEDAY) {
        app.log('Deleting inactive account ' + user.name);
        user.markAsDeleted(HopObject.MANAGEMENT);
        user.notified = null;
        user.log(root, 'Deleted inactive account ' + user.name);
      }
    });
    res.commit();
  }

  // These only depend on root, but there is no request defining them
  res.handlers.site = root;
  Admin.getInactiveAccounts(mode, days, Admin.MAXPHASEOUTMAILS, false).forEach(function(user) {
    try {
      sendMail(user.email, gettext('[{0}] Warning: Account will be deleted', root.title),
          user.renderSkinAsString('$User#notify_phaseOut', {href: root.members.href('login')}));
      user.notified = new Date;
      app.log('Warned inactive account ' + user.name);
    } catch (ex) {
      app.logger.error('Failed to warn inactive account ' + user.name + ' due to ' + ex);
    }
    // Do not send the same warning again if this is interrupted
    res.commit();
  });
  return;
};

/**
 * Displays the accounts affected by the current settings without changing anything.
 */
Admin.prototype.phaseout_action = function() {
  var days = parseInt(root.accountInactivityPeriod, 10);
  var limit = 100;
  res.data.title = gettext('Inactive Accounts');
  if (days > 0) {
    // Without any mode this is a preview of the most careful one
    var mode = root.accountPhaseOutMode === Admin.ALL ? Admin.ALL : Admin.WITHOUTCONTENT;
    res.data.days = days;
    res.data.withoutContent = Admin.countInactiveAccounts(Admin.WITHOUTCONTENT, days);
    res.data.all = Admin.countInactiveAccounts(Admin.ALL, days);
    res.data.list = renderList(Admin.getInactiveAccounts(mode, days, limit), '$User#inactive');
  }
  res.data.body = this.renderSkinAsString(days > 0 ? '$Admin#phaseOut' : '$Admin#phaseOutMissing');
  root.renderSkin('Site#page');
  return;
};
