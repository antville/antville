// Tests the deletion of polls: placeholders, roles, permissions, votes and lists.
//
// Creates its own accounts and content and removes them again. Only run it in a test installation.

var tests = [
  'testChoicesAndVotesAreGone',
  'testRoles',
  'testMacro',
  'testPermissions',
  'testAuthorsCannotRemoveModeratedPlaceholder',
  'testPlaceholderIsNotListed',
  'testPages',
  'testDeletingPlaceholderRemovesPoll',
  'testStatusCannotBeSubmitted',
  'testActivity'
];

var site, users;

var createUser = function(name, status) {
  HopObject.confirmConstructor(User);
  var user = User.getByName(name) || User.add({name: name, hash: 'none', email: name + '@example.invalid'});
  user.status = status || User.REGULAR;
  return user;
};

var as = function(user) {
  user ? session.login(user) : session.logout();
  res.handlers.site = site;
  res.handlers.membership = user && site ? Membership.getByName(user.name, site) : null;
};

var setup = function() {
  site = null;
  session.data.token = 'token';
  users = {
    owner: createUser('poll-test-owner', User.TRUSTED),
    author: createUser('poll-test-author'),
    reader: createUser('poll-test-reader'),
    admin: createUser('poll-test-admin', User.PRIVILEGED)
  };
  // An aborted test run can leave the site behind
  var leftover = Site.getByName('poll-test-deletion');
  leftover && Site.remove.call(leftover);
  res.commit();
  as(users.owner);
  site = Site.add({name: 'poll-test-deletion', title: 'Test'}, users.owner);
  Membership.add(users.owner, Membership.OWNER, site);
  Membership.add(users.author, Membership.CONTRIBUTOR, site);
  Membership.add(users.reader, Membership.SUBSCRIBER, site);
  site.mode = Site.PUBLIC;
  site.commentMode = Site.ENABLED;
  as(users.owner);
  res.commit();
};

var cleanup = function() {
  // Store everything first, otherwise pending changes are written after their site was removed
  res.commit();
  as(users.admin);
  site && Site.remove.call(site);
  session.logout();
};

var create = function() {
  as(users.author);
  var poll = Poll.add({question: 'Secret question', title_array: ['Secret yes', 'Secret no'], save: Poll.OPEN}, site);
  res.commit();
  as(users.reader);
  poll.vote({choice: poll.get(0)._id});
  res.commit();
  return poll;
};

var remove = function(poll, user) {
  as(user);
  Poll.remove.call(poll);
  res.commit();
};

var render = function(source) {
  return site.renderSkinAsString(createSkin(source)).trim();
};

var contains = function(collection, item) {
  return collection.list().some(function(other) {
    return other._id === item._id;
  });
};

var testChoicesAndVotesAreGone = function() {
  var poll = create();
  var choice = poll.get(0);
  var ids = [choice._id, choice.get(0)._id];
  assertEqual(poll.votes.size(), 1);
  remove(poll, users.author);
  assertTrue(poll.isDeleted());
  assertEqual(poll.size(), 0);
  assertNull(poll.question);
  assertNull(Choice.getById(ids[0]));
  assertNull(Vote.getById(ids[1]));
};

var testRoles = function() {
  var roles = {
    author: 'This poll was removed by the author.',
    owner: 'This poll was removed by a moderator.',
    admin: 'This poll was removed by the management.'
  };
  for (var name in roles) {
    var poll = create();
    remove(poll, users[name]);
    assertEqual(poll.getPlaceholderText(), roles[name]);
  }
};

var testMacro = function() {
  var poll = create();
  assertTrue(render('<% poll ' + poll._id + ' %>').indexOf('Secret question') > -1);
  remove(poll, users.author);
  as(null);
  ['', ' link'].forEach(function(mode) {
    var html = render('<% poll ' + poll._id + mode + ' %>');
    assertTrue(html.indexOf('This poll was removed by the author.') > -1);
    assertEqual(html.indexOf('Secret'), -1);
    assertEqual(html.indexOf('<form'), -1);
  });
};

var testPermissions = function() {
  var poll = create();
  remove(poll, users.author);
  Object.keys(users).forEach(function(name) {
    as(users[name]);
    assertTrue(poll.getPermission('main'));
    ['edit', 'status'].forEach(function(action) {
      assertFalse(Boolean(poll.getPermission(action)));
    });
    assertEqual(poll.getPermission('delete'), name !== 'reader');
  });
  as(null);
  assertTrue(poll.getPermission('main'));
};

var testAuthorsCannotRemoveModeratedPlaceholder = function() {
  ['owner', 'admin'].forEach(function(name) {
    var poll = create('moderated-placeholder-' + name);
    remove(poll, users[name]);
    as(users.author);
    assertFalse(poll.getPermission('delete'));
    as(users.owner);
    assertTrue(poll.getPermission('delete'));
  });
};

var testPlaceholderIsNotListed = function() {
  var poll = create();
  var membership = Membership.getByName(users.author.name, site);
  assertTrue(contains(site.polls.available, poll));
  assertTrue(contains(site.polls.running, poll));
  assertTrue(contains(membership.polls, poll));
  remove(poll, users.author);
  assertFalse(contains(site.polls.available, poll));
  assertFalse(contains(site.polls.running, poll));
  assertFalse(contains(membership.polls, poll));
};

var testPages = function() {
  var poll = create();
  remove(poll, users.owner);
  as(null);
  res.handlers.membership = User.getMembership();
  res.handlers.layout = site.layout;
  ['main_action', 'result_action'].forEach(function(action) {
    res.push();
    poll[action]();
    var page = res.pop();
    assertEqual(res.status, 410);
    res.status = 200;
    assertTrue(page.indexOf('<em>This poll was removed by a moderator.</em>') > -1);
    ['Secret', 'poll-test-author', 'undefined', 'Unhandled'].forEach(function(text) {
      assertEqual(page.indexOf(text), -1);
    });
  });
};

var testDeletingPlaceholderRemovesPoll = function() {
  var poll = create();
  var id = poll._id;
  remove(poll, users.author);
  remove(Poll.getById(id), users.owner);
  assertNull(Poll.getById(id));
};

var testStatusCannotBeSubmitted = function() {
  var poll = create();
  as(users.author);
  var update = function(status) {
    poll.update({question: 'Question', title_array: ['a', 'b'], save: status});
    return poll.status;
  };
  assertEqual(update('deleted'), Poll.CLOSED);
  assertEqual(update(Poll.OPEN), Poll.OPEN);
  assertNull(poll.closed);
  assertEqual(update(Poll.CLOSED), Poll.CLOSED);
  assertNotNull(poll.closed);
};

var testActivity = function() {
  var poll = create();
  remove(poll, users.author);
  as(users.admin);
  res.push();
  Admin.prototype.renderActivity(poll, '$Admin#timelineItem');
  assertTrue(res.pop().indexOf('This poll was removed by the author.') > -1);
};
