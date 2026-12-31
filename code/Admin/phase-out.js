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
 * within the grace period, it is deleted. Accounts without an e-mail address cannot be warned, but they are
 * deleted after the same periods.
 */

/**
 * @function
 * @returns {String[]}
 * @see defineConstants
 */
Admin.getAccountPhaseOutModes = defineConstants(Admin, markgettext('Disabled'), markgettext('Abandoned'), markgettext('All'));

/**
 * Without any warning, accounts are deleted after the same periods. This is useful for a lot of old accounts,
 * because their e-mail addresses are probably not valid any more, and the amount of e-mails is limited.
 * @function
 * @returns {String[]}
 * @see defineConstants
 */
Admin.getAccountPhaseOutWarnings = defineConstants(Admin, markgettext('E-Mail'), markgettext('None'));

/**
 * The maximum amount of accounts scheduled for deletion per night if nobody is warned.
 * @constant
 */
Admin.MAXSILENTPHASEOUTS = 10000;

/**
 * The maximum amount of accounts warned per night, because mail providers limit the amount of e-mails.
 * @constant
 */
Admin.MAXPHASEOUTMAILS = parseInt(getProperty('phaseOutMailLimit', 50), 10);

/**
 * The time after which no further accounts are warned in the same night, even if the limit is not reached.
 * @constant
 * @see Admin.MAXBATCHTIME
 */
Admin.MAXPHASEOUTTIME = 20 * Date.ONEMINUTE;

/**
 * Defines which accounts are affected. All of the conditions are part of the query, so accounts which are
 * not affected do not need to be loaded.
 *
 * Only regular accounts are affected, but not privileged, trusted or blocked ones.
 * @param {String} mode
 * @param {Number} days The amount of days an account needs to be inactive
 * @returns {String} The part of the query following `from`
 */
Admin.getInactiveAccountsQuery = function(mode, days) {
  var date = new Date(Date.now() - days * Date.ONEDAY).format('yyyy-MM-dd HH:mm:ss');
  var query = ["account where account.status = 'regular'",
      "coalesce(account.accessed, account.modified) < '" + date + "'"];

  if (mode === Admin.ABANDONED) {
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
 * @param {Number} limit The maximum amount of accounts
 * @param {Boolean} [isWarned] Only return accounts which were already warned (`true`) or not (`false`)
 * @returns {User[]} The affected accounts, starting with the one which was inactive for the longest time.
 * Without `isWarned`, the property `total` contains the amount of all affected accounts.
 */
Admin.getInactiveAccounts = function(mode, days, limit, isWarned) {
  // Counting separately would take the same time again
  var total = isWarned === undefined ? ', count(*) over () as total' : '';
  var query = 'select account.id' + total + ' from ' + Admin.getInactiveAccountsQuery(mode, days);
  if (isWarned !== undefined) {
    query += ' and ' + (isWarned ? '' : 'not ') + "exists (select 1 from metadata where metadata.parent_type = 'User' " +
        "and metadata.parent_id = account.id and metadata.name = 'notified')";
  }
  var ids = [];
  var sql = new Sql;
  // Accounts which could not be warned come last and take turns. The date is stored as text in milliseconds
  query += " order by coalesce((select max(metadata.value) from metadata where metadata.parent_type = 'User' " +
      "and metadata.parent_id = account.id and metadata.name = 'warningFailed'), '0'), coalesce(account.accessed, account.modified), account.id";
  sql.retrieve(query + ' limit ' + Number(limit));
  var count = 0;
  sql.traverse(function() {
    ids.push(this.id);
    count = Number(this.total);
  });
  var users = ids.map(function(id) {
    return User.getById(id);
  }).filter(Boolean);
  if (total) {
    users.total = count;
  }
  return users;
};

/**
 * @returns {User[]} All accounts which were warned, but not deleted yet
 */
Admin.getWarnedAccounts = function() {
  var ids = [];
  var sql = new Sql;
  sql.retrieve("select parent_id from metadata where parent_type = 'User' and name = 'notified'");
  sql.traverse(function() {
    ids.push(this.parent_id);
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
  var days = parseInt(root.accountNotificationPeriod, 10);
  var gracePeriod = parseInt(root.accountGracePeriod, 10);
  var isEnabled = mode === Admin.ABANDONED || mode === Admin.ALL;
  var warned = Admin.getWarnedAccounts();

  if (isEnabled && (!(days > 0) || !(gracePeriod > 0))) {
    app.logger.warn('Account phase-out needs a notification period and a grace period');
    isEnabled = false;
  }

  if (isEnabled && !User.isLoginAllowed({status: User.REGULAR})) {
    // The warning asks to log in, and accounts look inactive just because nobody is able to use them
    app.logger.warn('Account phase-out is paused because regular accounts are not allowed to log in');
    isEnabled = false;
  }

  if (!isEnabled) {
    // Otherwise, old warnings would still be valid if the phase-out is enabled again
    warned.forEach(function(user) {
      user.cancelPhaseOut();
    });
    res.commit();
    return;
  }

  Admin.deleteWarnedAccounts(warned, mode, days);
  res.commit();
  Admin.warnInactiveAccounts(mode, days, gracePeriod);
  return;
};

/**
 * Deletes accounts on the date they were told, unless they are not affected any more.
 * @param {User[]} warned
 * @param {String} mode
 * @param {Number} days
 */
Admin.deleteWarnedAccounts = function(warned, mode, days) {
  if (warned.length < 1) {
    return;
  }
  var affected = {};
  Admin.getInactiveAccounts(mode, days, warned.length, true).forEach(function(user) {
    affected[user._id] = true;
  });
  warned.forEach(function(user) {
    // Whoever has not got an e-mail needs one if warnings were switched on in the meantime
    var isUnaware = root.accountPhaseOutWarning !== Admin.NONE && user.hasEmail() && !user.getMetadata('wasMailed');
    if (!affected[user._id] || !user.deletionDate || isUnaware) {
      // The settings or the account have changed, so there needs to be a new warning next time
      user.cancelPhaseOut();
    } else if (new Date > user.deletionDate) {
      user.markAsDeleted(HopObject.MANAGEMENT);
      user.cancelPhaseOut();
      root.admin.log(root, 'Deleted inactive account ' + user.name);
      app.log('Deleted inactive account ' + user.name);
    }
  });
  return;
};

/**
 * Announces the deletion of inactive accounts. Without an e-mail address, or if warnings are switched off,
 * only the grace period starts.
 * @param {String} mode
 * @param {Number} days
 * @param {Number} gracePeriod The amount of days until the accounts are deleted
 */
Admin.warnInactiveAccounts = function(mode, days, gracePeriod) {
  // Give up after some failures in a row, because the mail server is probably not available
  var MAXFAILURES = 5;
  var failures = 0;
  var start = Date.now();
  var isSilent = root.accountPhaseOutWarning === Admin.NONE;
  var limit = isSilent ? Admin.MAXSILENTPHASEOUTS : Admin.MAXPHASEOUTMAILS;

  // The skin only depends on root, but there is no request defining this
  res.handlers.site = root;
  Admin.getInactiveAccounts(mode, days, limit, false).some(function(user) {
    try {
      var isMailed = !isSilent && user.hasEmail();
      if (isMailed) {
        var status = sendMail(user.email, gettext('[{0}] Warning: Account will be deleted', root.title),
            user.renderSkinAsString('$User#notify_phaseOut', {href: root.members.href('login')}), {immediate: true});
        if (status > 0) {
          throw Error('mail status ' + status);
        }
        failures = 0;
      }
      user.notified = new Date;
      user.deletionDate = new Date(Date.now() + gracePeriod * Date.ONEDAY);
      user.deleteMetadata('warningFailed');
      isMailed && user.setMetadata('wasMailed', true);
      app.log((isMailed ? 'Warned inactive account ' : 'Going to delete inactive account without a warning: ') + user.name);
    } catch (ex) {
      // This account has to wait for the others next time, so it does not use up the limit every night
      user.setMetadata('warningFailed', new Date);
      failures += 1;
      app.logger.error('Failed to warn inactive account ' + user.name + ' due to ' + ex);
    }
    // Do not send the same warning again if this is interrupted
    res.commit();
    return failures >= MAXFAILURES || Date.now() - start > Admin.MAXPHASEOUTTIME;
  });
  return;
};

/**
 * Displays the affected accounts without changing anything. The settings are only used by default,
 * so the effect of other ones can be displayed before they are saved.
 */
Admin.prototype.phaseout_action = function() {
  // Anything longer than a century makes no sense and could exceed the range of dates
  var days = Math.min(parseInt(req.data.days || root.accountNotificationPeriod, 10), 36500);
  var limit = 100;
  res.data.title = gettext('Inactive Accounts');
  if (days > 0) {
    // Without any mode this is a preview of the most careful one
    var mode = (req.data.mode || root.accountPhaseOutMode) === Admin.ALL ? Admin.ALL : Admin.ABANDONED;
    var accounts = Admin.getInactiveAccounts(mode, days, limit);
    var period = ngettext('{0} day', '{0} days', days);
    var total = accounts.total.format('#,##0');
    res.data.summary = mode === Admin.ALL ?
        gettext('Accounts which have not been used for {0}: {1}', period, total) :
        gettext('Abandoned accounts which have not been used for {0}: {1}', period, total);
    res.data.isAll = mode === Admin.ALL ? true : null;
    res.data.isSilent = root.accountPhaseOutWarning === Admin.NONE ? true : null;
    res.data.limit = accounts.total > limit ? limit : null;
    res.data.list = renderList(accounts, '$User#inactive');
  }
  res.data.body = this.renderSkinAsString(days > 0 ? '$Admin#phaseOut' : '$Admin#phaseOutMissing');
  root.renderSkin('Site#page');
  return;
};
