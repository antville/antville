// Tests the phase-out of inactive accounts: who is affected, warnings, grace period and deletion.
//
// Creates its own accounts and content and removes them again. No e-mails are sent.
// Only run it in a test installation: other inactive accounts there would be affected, too.

var tests = [
  'testDisabled',
  'testMissingPeriods',
  'testLoginNotAllowed',
  'testWarningAndDeletion',
  'testAccessCancelsPhaseOut',
  'testChangesCancelPhaseOut',
  'testExemptAccounts',
  'testAccountsWithoutEmail',
  'testMalformedEmail',
  'testChangedEmail',
  'testAccountsWithContent',
  'testSitesOfOwners',
  'testOwnerOfRoot',
  'testFailedQuery',
  'testInactiveOwners',
  'testLimit',
  'testTimeLimits',
  'testWithoutWarnings',
  'testFailedMail',
  'testUnavailableServer',
  'testFailedAccountsTakeTurns',
  'testShorterGracePeriod',
  'testMail',
  'testPreview',
  'testSettingsForm'
];

var NAMES = ['empty', 'author', 'second', 'admin', 'trusted', 'blocked', 'noemail', 'active'];
var users, sites, mails, original, settings;

var ago = function(days) {
  return new Date(Date.now() - days * Date.ONEDAY);
};

// Memberships are deleted with SQL, but Helma cannot remove an account with cached memberships which do not exist any more
var removeUser = function(user) {
  var id = user._id;
  user.invalidate();
  user = User.getById(id);
  user.deleteMetadata();
  user.remove();
};

var createUser = function(name) {
  name = 'phase-test-' + name;
  var user = User.getByName(name);
  if (user) {
    removeUser(user);
    res.commit();
  }
  session.data.token = 'token';
  user = User.add({name: name, hash: 'none', email: name + '@example.invalid'});
  user.accessed = ago(400);
  return user;
};

// The grace period is 30 days
var setWarned = function(user, days, isSilent) {
  isSilent || user.setMetadata('wasMailed', true);
  user.notified = ago(days);
  user.deletionDate = ago(days - 30);
};

var createSite = function(name, owner) {
  var site = Site.getByName('phase-test-' + name);
  if (site) {
    Site.remove.call(site);
    res.commit();
  }
  session.login(owner);
  site = Site.add({name: 'phase-test-' + name, title: name}, owner);
  Membership.add(owner, Membership.OWNER, site);
  res.commit();
  sites.push(site);
  return site;
};

var createStory = function(site, user) {
  session.login(user);
  res.handlers.site = site;
  var story = Story.add({title: 'Title', text: 'Text'}, site, user);
  res.commit();
  return story;
};

var setup = function() {
  sites = [];
  mails = [];
  original = {sendMail: global.sendMail, limit: Admin.MAXPHASEOUTMAILS, mailTime: Admin.MAXPHASEOUTTIME, batchTime: Admin.MAXBATCHTIME};
  original.replace = function() {
    global.sendMail = function(recipient, subject, body, options) {
      mails.push({recipient: String(recipient), subject: String(subject), body: String(body), options: options});
      return 0;
    };
  };
  original.replace();
  settings = {};
  ['accountPhaseOutMode', 'accountPhaseOutWarning', 'accountNotificationPeriod', 'accountGracePeriod', 'loginScope'].forEach(function(name) {
    settings[name] = root[name];
  });
  users = {};
  NAMES.forEach(function(name) {
    users[name] = createUser(name);
  });
  users.admin.status = User.PRIVILEGED;
  users.trusted.status = User.TRUSTED;
  users.blocked.status = User.BLOCKED;
  users.noemail.email = '';
  users.active.accessed = ago(364);
  root.accountPhaseOutMode = Admin.ABANDONED;
  root.accountPhaseOutWarning = null;
  root.accountNotificationPeriod = 365;
  root.accountGracePeriod = 30;
  root.loginScope = Admin.REGULAR;
  session.logout();
  res.commit();
};

var cleanup = function() {
  // Store everything first, otherwise pending changes are written after their site was removed
  res.commit();
  global.sendMail = original.sendMail;
  Admin.MAXPHASEOUTMAILS = original.limit;
  Admin.MAXPHASEOUTTIME = original.mailTime;
  Admin.MAXBATCHTIME = original.batchTime;
  for (var key in settings) {
    root[key] = settings[key];
  }
  session.logout();
  sites.forEach(function(site) {
    Site.getById(site._id) && Site.remove.call(site);
  });
  res.commit();
  NAMES.forEach(function(name) {
    removeUser(users[name]);
  });
  res.commit();
};

var run = function() {
  mails = [];
  session.logout();
  res.commit();
  Admin.phaseOutAccounts();
  res.commit();
  // Ignore other inactive accounts of the test installation
  return mails.filter(function(mail) {
    return mail.recipient.startsWith('phase-test-');
  }).map(function(mail) {
    return mail.recipient.replace(/^phase-test-|@.*$/g, '');
  }).sort().join();
};

var testDisabled = function() {
  [Admin.DISABLED, null, 'unknown'].forEach(function(mode) {
    root.accountPhaseOutMode = mode;
    setWarned(users.author, 100);
    assertEqual(run(), '');
    assertEqual(users.author.status, User.REGULAR);
    assertNull(users.author.notified);
  });
  // Old warnings are not valid any more after enabling it again
  root.accountPhaseOutMode = Admin.ABANDONED;
  assertEqual(run(), 'author,empty,second');
  assertEqual(users.author.status, User.REGULAR);
};

var testMissingPeriods = function() {
  setWarned(users.author, 100);
  [['', 30], [365, ''], [0, 30], [365, 0], [-1, 30], ['x', 30]].forEach(function(values) {
    root.accountNotificationPeriod = values[0];
    root.accountGracePeriod = values[1];
    assertEqual(run(), '');
    assertEqual(users.author.status, User.REGULAR);
  });
};

// Nobody could keep the account by logging in
var testLoginNotAllowed = function() {
  [Admin.TRUSTED, Admin.PRIVILEGED, null].forEach(function(scope) {
    root.loginScope = scope;
    setWarned(users.author, 100);
    assertEqual(run(), '');
    assertEqual(users.author.status, User.REGULAR);
    assertNull(users.author.notified);
  });
  // There are new warnings as soon as it is possible again
  root.loginScope = Admin.REGULAR;
  assertEqual(run(), 'author,empty,second');
  // This scope means that there is no restriction
  root.loginScope = Admin.NONE;
  run();
  assertNotNull(users.author.notified);
  assertEqual(users.author.status, User.REGULAR);
};

var testWarningAndDeletion = function() {
  assertEqual(run(), 'author,empty,second');
  assertNotNull(users.empty.notified);
  assertEqual(users.empty.status, User.REGULAR);
  // Nobody is warned twice
  assertEqual(run(), '');
  setWarned(users.empty, 29);
  run();
  assertEqual(users.empty.status, User.REGULAR);
  setWarned(users.empty, 31);
  assertEqual(run(), '');
  assertEqual(users.empty.status, User.DELETED);
  assertEqual(users.empty.deletedBy, HopObject.MANAGEMENT);
  // Neither the former password nor an empty one
  assertTrue(Boolean(users.empty.hash) && users.empty.hash !== 'none');
  assertNull(users.empty.notified);
  assertEqual(users.second.status, User.REGULAR);
  // Administrators can see what happened
  root.admin.entries.invalidate();
  assertEqual(root.admin.entries.get(0).action, 'Deleted inactive account phase-test-empty');
  // The queue does the rest
  Admin.purgeAccounts();
  res.commit();
  Admin.dequeue();
  res.commit();
  assertEqual(users.empty.email, '');
  assertTrue(Boolean(users.empty.deleted));
  assertNotNull(User.getByName('phase-test-empty'));
};

var testAccessCancelsPhaseOut = function() {
  run();
  setWarned(users.empty, 31);
  users.empty.recordAccess();
  assertNull(users.empty.notified);
  run();
  assertEqual(users.empty.status, User.REGULAR);
  // There is a new warning if the account becomes inactive again
  users.empty.accessed = ago(400);
  assertEqual(run(), 'empty');
  assertEqual(users.empty.status, User.REGULAR);
};

var testChangesCancelPhaseOut = function() {
  run();
  users.empty.notified = setWarned(users.second, 31);
  users.empty.status = User.TRUSTED;
  root.accountNotificationPeriod = 500;
  run();
  ['empty', 'second'].forEach(function(name) {
    assertNull(users[name].notified);
    assertFalse(users[name].status === User.DELETED);
  });
};

var testExemptAccounts = function() {
  root.accountPhaseOutMode = Admin.ALL;
  assertEqual(run(), 'author,empty,second');
  var status = {admin: User.PRIVILEGED, trusted: User.TRUSTED, blocked: User.BLOCKED, active: User.REGULAR};
  for (var name in status) {
    setWarned(users[name], 100);
  }
  run();
  for (name in status) {
    assertEqual(users[name].status, status[name]);
  }
};

// They get the same grace period, but there is no way to tell them
var testAccountsWithoutEmail = function() {
  assertEqual(run(), 'author,empty,second');
  assertNotNull(users.noemail.notified);
  assertTrue(Math.abs(users.noemail.deletionDate - ago(-30)) < Date.ONEHOUR);
  setWarned(users.noemail, 29);
  run();
  assertEqual(users.noemail.status, User.REGULAR);
  // Using the account is still enough to keep it
  users.noemail.recordAccess();
  assertNull(users.noemail.notified);
  users.noemail.accessed = ago(400);
  [null, ' '].forEach(function(email) {
    users.noemail.cancelPhaseOut();
    users.noemail.email = email;
    assertEqual(run(), '');
    assertNotNull(users.noemail.notified);
  });
  setWarned(users.noemail, 31);
  assertEqual(run(), '');
  assertEqual(users.noemail.status, User.DELETED);
  assertEqual(users.noemail.deletedBy, HopObject.MANAGEMENT);
};

var testMalformedEmail = function() {
  // None of them may count as a failed e-mail, because sending stops after some failures in a row
  ['none', 'name@', '@example.invalid', 'name@localhost', 'name @example.invalid', 'a@example.invalid, b@example.invalid'].forEach(function(email) {
    users.noemail.cancelPhaseOut();
    users.noemail.email = email;
    assertFalse(users.noemail.hasEmail());
    assertEqual(run().indexOf('noemail'), -1);
    assertNotNull(users.noemail.notified);
    assertNull(users.noemail.getMetadata('warningFailed'));
  });
  // Unusual addresses still get a warning
  [' phase-test-noemail@example.invalid ', 'phase-test-noemail@exämple.invalid', 'phase-test-noemail+tag@sub.example.invalid'].forEach(function(email) {
    users.noemail.cancelPhaseOut();
    users.noemail.email = email;
    assertTrue(users.noemail.hasEmail());
    mails = [];
    run();
    assertEqual(mails.map(function(mail) {
      return mail.recipient;
    }).filter(function(recipient) {
      return recipient === email.trim();
    }).length, 1);
  });
};

var testChangedEmail = function() {
  run();
  setWarned(users.noemail, 31);
  setWarned(users.empty, 31);
  session.login(users.admin);
  users.noemail.update({email: 'phase-test-noemail@example.invalid', status: User.REGULAR});
  users.empty.update({email: users.empty.email, status: User.REGULAR});
  assertNull(users.noemail.notified);
  assertNotNull(users.empty.notified);
  // The new address gets a warning first
  assertEqual(run(), 'noemail');
  assertEqual(users.noemail.status, User.REGULAR);
  assertEqual(users.empty.status, User.DELETED);
};

var testAccountsWithContent = function() {
  var site = createSite('content', users.active);
  createStory(site, users.author);
  assertEqual(run(), 'empty,second');
  root.accountPhaseOutMode = Admin.ALL;
  assertEqual(run(), 'author');
};

var testOwnerOfRoot = function() {
  var membership = Membership.add(users.author, Membership.OWNER, root);
  res.commit();
  try {
    root.accountPhaseOutMode = Admin.ALL;
    // Without any owner, the root site would be assigned to the next visitor
    assertEqual(run(), 'empty,second');
    // Any other role does not matter
    membership.role = Membership.MANAGER;
    res.commit();
    assertEqual(run(), 'author');
  } finally {
    membership.remove();
    res.commit();
  }
};

var testFailedQuery = function() {
  var getQuery = Admin.getInactiveAccountsQuery;
  var purgeReferrers = Admin.purgeReferrers;
  var dequeue = Admin.dequeue;
  var lastRun = global.nightly.lastRun;
  setWarned(users.empty, 10);
  res.commit();
  var date = Number(users.empty.deletionDate);
  try {
    Admin.getInactiveAccountsQuery = function() {
      return 'missing_table where 1 = 1';
    };
    assertThrows(function() {
      Admin.phaseOutAccounts();
    });
    // The other jobs are not part of this test, but the nightly job must not start again right away
    Admin.purgeReferrers = Admin.dequeue = function() {};
    global.nightly.lastRun = null;
    nightly();
    assertNotNull(global.nightly.lastRun);
  } finally {
    Admin.getInactiveAccountsQuery = getQuery;
    Admin.purgeReferrers = purgeReferrers;
    Admin.dequeue = dequeue;
    global.nightly.lastRun = lastRun;
  }
  // The grace period continues
  assertNotNull(users.empty.notified);
  assertEqual(Number(users.empty.deletionDate), date);
};

var testSitesOfOwners = function() {
  var site = createSite('owned', users.author);
  // Owning a site counts as content
  assertEqual(run(), 'empty,second');
  root.accountPhaseOutMode = Admin.ALL;
  createStory(site, users.author);
  assertEqual(run(), 'author');
  users.author.cancelPhaseOut();
  // Content by others does not protect the owner
  createStory(site, users.active);
  assertEqual(run(), 'author');
  users.author.cancelPhaseOut();
  // Another owner makes no difference, either
  Membership.add(users.active, Membership.OWNER, site);
  assertEqual(run(), 'author');
  users.author.cancelPhaseOut();
  // Trusting a site does not mean trusting its owners
  site.status = Site.TRUSTED;
  assertEqual(run(), 'author');
};

var testInactiveOwners = function() {
  var site = createSite('inactive', users.author);
  var id = site._id;
  Membership.add(users.second, Membership.OWNER, site);
  createStory(site, users.active);
  root.accountPhaseOutMode = Admin.ALL;
  users.noemail.accessed = users.empty.accessed = new Date;
  setWarned(users.author, 31);
  res.commit();
  // The other owner is inactive, too, but still there
  assertEqual(run(), 'second');
  assertEqual(users.author.status, User.DELETED);
  User.remove.call(users.author);
  res.commit();
  assertNotNull(Site.getById(id));
  // Nobody is left now, so the site is deleted including the content of others
  setWarned(users.second, 31);
  res.commit();
  assertEqual(run(), '');
  assertEqual(users.second.status, User.DELETED);
  User.remove.call(users.second);
  res.commit();
  assertNull(Site.getById(id));
};

var testLimit = function() {
  users.noemail.accessed = new Date;
  Admin.MAXPHASEOUTMAILS = 2;
  users.second.accessed = ago(500);
  assertEqual(run().split(',').length, 2);
  assertNotNull(users.second.notified);
  assertEqual(run().split(',').length, 1);
  assertEqual(run(), '');
};

var testWithoutWarnings = function() {
  root.accountPhaseOutWarning = Admin.NONE;
  // The limit only applies to e-mails
  Admin.MAXPHASEOUTMAILS = 1;
  assertEqual(run(), '');
  ['empty', 'second', 'noemail'].forEach(function(name) {
    assertNotNull(users[name].notified);
    assertNotNull(users[name].deletionDate);
    assertEqual(users[name].status, User.REGULAR);
  });
  assertNull(users.active.notified);

  // Nobody is deleted before the grace period is over
  assertEqual(run(), '');
  assertEqual(users.empty.status, User.REGULAR);
  setWarned(users.empty, 31, true);
  setWarned(users.noemail, 31, true);
  res.commit();
  assertEqual(run(), '');
  assertEqual(users.empty.status, User.DELETED);
  assertEqual(users.noemail.status, User.DELETED);

  // If warnings are switched on, nobody is deleted without one, except it is not possible
  setWarned(users.second, 31, true);
  root.accountPhaseOutWarning = 'e-mail';
  Admin.MAXPHASEOUTMAILS = original.limit;
  assertEqual(run(), 'author,second');
  assertEqual(users.second.status, User.REGULAR);
  assertTrue(users.second.deletionDate > new Date);
  // Now it counts
  setWarned(users.second, 31, true);
  res.commit();
  assertEqual(run(), '');
  assertEqual(users.second.status, User.DELETED);
};

var testTimeLimits = function() {
  users.noemail.accessed = new Date;
  users.second.accessed = ago(500);
  Admin.MAXPHASEOUTTIME = -1;
  assertEqual(run(), 'second');

  // The remaining jobs are not lost
  users.empty.markAsDeleted(HopObject.MANAGEMENT);
  res.commit();
  Admin.purgeAccounts();
  res.commit();
  var job = users.empty.job;
  assertTrue(Boolean(job));
  Admin.MAXBATCHTIME = -1;
  Admin.dequeue();
  assertFalse(Boolean(users.empty.deleted));
  // It is not queued twice
  Admin.purgeAccounts();
  assertEqual(users.empty.job, job);
  Admin.MAXBATCHTIME = original.batchTime;
  Admin.dequeue();
  assertTrue(Boolean(users.empty.deleted));
  res.commit();
  var amount = Admin.getJobs().length;
  Admin.purgeAccounts();
  assertEqual(Admin.getJobs().length, amount);
};

var testFailedMail = function() {
  users.noemail.accessed = new Date;
  // Sending can fail with an error or with a status
  var attempts = [];
  global.sendMail = function(recipient) {
    attempts.push(String(recipient));
    if (attempts.length % 2) {
      throw Error('Made-up error');
    }
    return 10;
  };
  run();
  assertTrue(attempts.length > 2);
  ['empty', 'author', 'second'].forEach(function(name) {
    assertNull(users[name].notified);
    assertNull(users[name].deletionDate);
  });
  // The others come first next time
  users.author.deleteMetadata('warningFailed');
  users.author.accessed = ago(366);
  Admin.MAXPHASEOUTMAILS = 1;
  original.replace();
  assertEqual(run(), 'author');
  assertEqual(run().split(',').length, 1);
  assertEqual(run().split(',').length, 1);
  assertNotNull(users.empty.notified);
  assertNull(users.empty.getMetadata('warningFailed'));
};

var testUnavailableServer = function() {
  var getAccounts = Admin.getInactiveAccounts;
  var attempts = 0;
  Admin.getInactiveAccounts = function(mode, days, limit, isWarned) {
    return isWarned ? [] : new Array(20).join().split(',').map(function() {
      return users.empty;
    });
  };
  global.sendMail = function() {
    attempts += 1;
    return 10;
  };
  try {
    run();
  } finally {
    Admin.getInactiveAccounts = getAccounts;
  }
  assertEqual(attempts, 5);
};

var testFailedAccountsTakeTurns = function() {
  users.noemail.accessed = new Date;
  Admin.MAXPHASEOUTMAILS = 1;
  // The account with the oldest access failed most recently
  users.empty.accessed = ago(900);
  users.empty.setMetadata('warningFailed', ago(1));
  users.author.setMetadata('warningFailed', ago(3));
  users.second.setMetadata('warningFailed', ago(2));
  assertEqual(run(), 'author');
  assertEqual(run(), 'second');
  assertEqual(run(), 'empty');
};

// The date in the e-mail is a promise
var testShorterGracePeriod = function() {
  run();
  assertTrue(Math.abs(users.empty.deletionDate - ago(-30)) < Date.ONEHOUR);
  users.empty.notified = ago(20);
  users.empty.deletionDate = ago(-10);
  root.accountGracePeriod = 5;
  run();
  assertEqual(users.empty.status, User.REGULAR);
  assertNotNull(users.empty.notified);
};

var testMail = function() {
  run();
  var mail = mails.filter(function(mail) {
    return mail.recipient === 'phase-test-empty@example.invalid';
  })[0];
  assertTrue(mail.options.immediate);
  assertTrue(mail.subject.indexOf(root.title) > -1);
  assertEqual(mail.subject.indexOf('{0}'), -1);
  ['phase-test-empty', String(root.locale).startsWith('de') ? 'in 30 Tagen' : 'in 30 days', '<' + root.members.href('login') + '>'].forEach(function(text) {
    assertTrue(mail.body.indexOf(text) > -1);
  });
  ['{0}', '{1}', '<%', 'undefined'].forEach(function(text) {
    assertEqual(mail.body.indexOf(text), -1);
  });
};

// Runs the code of the form without a browser
var testSettingsForm = function() {
  session.login(users.admin);
  res.handlers.site = root;
  res.handlers.layout = root.layout;
  res.handlers.membership = User.getMembership();
  res.push();
  (new Admin).main_action();
  var page = res.pop();
  var source = page.match(/x-data='(\{\s+mode:[^']+)'/)[1];
  var form = (new Function('return ' + source))();
  assertEqual(form.mode, Admin.ABANDONED);
  assertEqual(form.period, '365');
  assertTrue(form.isReady());
  form.mode = Admin.ALL;
  form.period = '30';
  assertEqual(form.getUrl(), root.admin.href('phase-out') + '?mode=all&days=30');
  form.period = '';
  assertFalse(form.isReady());
  form.period = '30';
  form.mode = Admin.DISABLED;
  assertFalse(form.isReady());
};

var testPreview = function() {
  session.login(users.admin);
  res.handlers.site = root;
  res.handlers.layout = root.layout;
  res.handlers.membership = User.getMembership();
  setWarned(users.second, 3);
  res.commit();
  res.push();
  (new Admin)['phase-out_action']();
  var page = res.pop();
  ['phase-test-empty', 'phase-test-second'].forEach(function(text) {
    assertTrue(page.indexOf(text) > -1);
  });
  ['phase-test-trusted', 'phase-test-active', 'undefined', '{0}', 'Unhandled'].forEach(function(text) {
    assertEqual(page.indexOf(text), -1);
  });
  // The form links to the page with settings which are not saved yet
  var preview = function(data) {
    ['mode', 'days'].forEach(function(name) {
      req.data[name] = data[name];
    });
    res.push();
    try {
      (new Admin)['phase-out_action']();
    } finally {
      // The navigation next to it contains the name of the current user
      var result = res.pop().split('<h1>')[1].split('</table>')[0];
      req.data.mode = req.data.days = null;
    }
    return result;
  };
  var list = preview({days: '363', mode: Admin.ABANDONED});
  assertTrue(list.indexOf('phase-test-active') > -1);
  // Other inactive accounts of the test installation count, too
  assertTrue(/<strong>[^<]*363[^<]*: \d+<\/strong>/.test(list));
  // In German, the singular needs another case
  var locale = root.cache.locale;
  root.cache.locale = java.util.Locale.GERMAN;
  try {
    var singular = preview({days: '1', mode: Admin.ALL});
    var plural = preview({days: '2', mode: Admin.ABANDONED});
  } finally {
    root.cache.locale = locale;
  }
  assertTrue(singular.indexOf('Konten, die einen Tag lang nicht verwendet wurden: ') > -1);
  assertTrue(plural.indexOf('Verwaiste Konten, die 2 Tage lang nicht verwendet wurden: ') > -1);
  assertEqual(preview({days: '364000000000'}).indexOf('phase-test-'), -1);
  assertEqual(preview({days: "1' or 1=1"}).indexOf('phase-test-trusted'), -1);
  assertEqual(preview({days: '-1'}).indexOf('<table'), -1);
  createStory(createSite('preview', users.active), users.second);
  session.login(users.admin);
  res.handlers.site = root;
  assertEqual(preview({mode: Admin.ABANDONED}).indexOf('phase-test-second'), -1);
  assertTrue(preview({mode: Admin.ALL}).indexOf('phase-test-second') > -1);
  // The column with the dates is only displayed if there are any
  var countCells = function(html) {
    var amounts = {};
    html.split('</tbody>')[0].split('<tr>').slice(1).forEach(function(row) {
      amounts[row.split(/<t[hd]>/).length - 1] = true;
    });
    return Object.keys(amounts).join();
  };
  setWarned(users.empty, 3);
  res.commit();
  var scheduled = preview({mode: Admin.ALL});
  // Every row needs the same amount of cells, with or without a date
  assertEqual(countCells(scheduled), '4');
  assertTrue(scheduled.indexOf(gettext('Deletion Date')) > -1);
  assertTrue(scheduled.indexOf(formatDate(users.empty.deletionDate, 'short')) > -1);
  NAMES.forEach(function(name) {
    users[name].cancelPhaseOut();
  });
  res.commit();
  var unscheduled = preview({mode: Admin.ALL});
  assertEqual(countCells(unscheduled), '3');
  assertEqual(unscheduled.indexOf(gettext('Deletion Date')), -1);
  assertEqual(root.accountPhaseOutMode, Admin.ABANDONED);
  assertEqual(root.accountNotificationPeriod, 365);

  // Nothing has changed
  assertEqual(mails.length, 0);
  assertNull(users.empty.notified);
};
