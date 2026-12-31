// Tests the deletion of files: placeholders, roles, permissions, lists and replacement.
//
// Creates its own accounts and content and removes them again. Only run it in a test installation.

var tests = [
  'testFileAndContentAreGone',
  'testRoles',
  'testMacro',
  'testPermissions',
  'testAuthorsCannotRemoveModeratedPlaceholder',
  'testPlaceholderIsNotListed',
  'testPage',
  'testReplacement',
  'testEmptyReplacementKeepsPlaceholder',
  'testDeletingPlaceholderRemovesFile',
  'testRemoveCompletely',
  'testRequestsOfReplacement',
  'testQueuedImport'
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
    owner: createUser('file-test-owner', User.TRUSTED),
    author: createUser('file-test-author'),
    reader: createUser('file-test-reader'),
    admin: createUser('file-test-admin', User.PRIVILEGED)
  };
  // An aborted test run can leave the site behind
  var leftover = Site.getByName('file-test-deletion');
  leftover && Site.remove.call(leftover);
  res.commit();
  as(users.owner);
  site = Site.add({name: 'file-test-deletion', title: 'Test'}, users.owner);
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

var getMime = function(name) {
  return new Packages.helma.util.MimePart(name, new java.lang.String('Secret text').getBytes(), 'text/plain');
};

var create = function(name) {
  as(users.author);
  var file = File.add({file: getMime(name + '.txt'), name: name, description: 'Secret description'}, site, users.author);
  res.commit();
  return file;
};

var remove = function(file, user) {
  as(user);
  File.remove.call(file);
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

var testFileAndContentAreGone = function() {
  var item = create('gone');
  var file = item.getFile();
  assertTrue(file.exists());
  remove(item, users.author);
  assertFalse(file.exists());
  assertTrue(item.isDeleted());
  assertEqual(Object.keys(item.getMetadata()).join(), 'deletedBy');
};

var testRoles = function() {
  var roles = {
    author: 'This file was removed by the author.',
    owner: 'This file was removed by a moderator.',
    admin: 'This file was removed by the management.'
  };
  for (var name in roles) {
    var item = create('role-' + name);
    remove(item, users[name]);
    assertEqual(render('<% file role-' + name + ' %>'), '<em>' + roles[name] + '</em>');
  }
};

var testMacro = function() {
  var item = create('macro');
  assertTrue(render('<% file macro %>').indexOf('Secret description') > -1);
  remove(item, users.author);
  as(null);
  ['<% file macro %>', '<% file macro player %>', '<% file macro skin=audio %>'].forEach(function(source) {
    assertEqual(render(source), '<em>This file was removed by the author.</em>');
  });
  assertEqual(render('<% file macro url %>'), item.href());
};

var testPermissions = function() {
  var item = create('permissions');
  assertTrue(Boolean(item.getPermission('edit')));
  remove(item, users.author);
  Object.keys(users).forEach(function(name) {
    as(users[name]);
    assertTrue(item.getPermission('main'));
    assertFalse(Boolean(item.getPermission('edit')));
    assertEqual(item.getPermission('delete'), name !== 'reader');
  });
};

var testAuthorsCannotRemoveModeratedPlaceholder = function() {
  ['owner', 'admin'].forEach(function(name) {
    var item = create('moderated-placeholder-' + name);
    remove(item, users[name]);
    as(users.author);
    assertFalse(item.getPermission('delete'));
    as(users.owner);
    assertTrue(item.getPermission('delete'));
  });
};

var testPlaceholderIsNotListed = function() {
  var item = create('listed');
  var membership = Membership.getByName(users.author.name, site);
  assertTrue(contains(site.files.available, item));
  assertTrue(contains(membership.files, item));
  remove(item, users.author);
  assertFalse(contains(site.files.available, item));
  assertFalse(contains(membership.files, item));
  assertEqual(site.files.get('listed')._id, item._id);
};

var testPage = function() {
  var item = create('page');
  remove(item, users.owner);
  as(null);
  res.handlers.membership = User.getMembership();
  res.handlers.layout = site.layout;
  res.push();
  item.main_action();
  var page = res.pop();
  assertEqual(res.status, 410);
  res.status = 200;
  assertTrue(page.indexOf('<em>This file was removed by a moderator.</em>') > -1);
  ['Secret', 'file-test-author', 'undefined', 'Unhandled'].forEach(function(text) {
    assertEqual(page.indexOf(text), -1);
  });
};

var testReplacement = function() {
  var item = create('replaced');
  remove(item, users.author);
  as(users.owner);
  var other = File.add({file: getMime('replaced.txt')}, site, users.owner);
  res.commit();
  assertEqual(other._id, item._id);
  assertEqual(other.name, 'replaced');
  assertFalse(other.isDeleted());
  assertNull(other.getMetadata('deletedBy'));
  assertEqual(other.creator, users.owner);
  assertTrue(other.getFile().exists());
  assertTrue(contains(site.files.available, other));
};

// Browsers submit an empty file if none was chosen
var testEmptyReplacementKeepsPlaceholder = function() {
  var item = create('empty');
  remove(item, users.author);
  as(users.owner);
  assertThrows(function() {
    var bytes = new java.lang.String('').getBytes();
    File.add({name: 'empty', file: new Packages.helma.util.MimePart('', bytes, 'application/octet-stream')}, site, users.owner);
  });
  res.commit();
  assertTrue(item.isDeleted());
  assertEqual(item.getDeletedBy(), HopObject.AUTHOR);
};

var testDeletingPlaceholderRemovesFile = function() {
  var item = create('twice');
  var id = item._id;
  remove(item, users.author);
  remove(File.getById(id), users.owner);
  assertNull(File.getById(id));
};

var testRemoveCompletely = function() {
  var item = create('temporary');
  var id = item._id;
  var file = item.getFile();
  item.removeCompletely();
  res.commit();
  assertNull(File.getById(id));
  assertFalse(file.exists());
};

var testRequestsOfReplacement = function() {
  var item = create('popular');
  item.requests = 42;
  remove(item, users.author);
  var other = create('popular');
  assertEqual(other._id, item._id);
  assertEqual(other.requests, 0);
};

var testQueuedImport = function() {
  var item = create('import');
  var id = item._id;
  site.import_id = id;
  res.commit();
  remove(item, users.owner);
  assertNull(File.getById(id));
};
