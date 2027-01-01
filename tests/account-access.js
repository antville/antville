// Tests when the date of the last access of an account is updated, and who can see it.
//
// Creates its own accounts and removes them again. Only run it in a test installation.

var tests = [
  'testNewAccount',
  'testOncePerDay',
  'testRequest',
  'testApi',
  'testChangesByOthers',
  'testVisibility'
];

var users, loginScope;
var old = new Date(2020, 0, 1);

var createUser = function(name, status) {
  var user = User.getByName(name);
  if (user) {
    user.deleteMetadata();
    user.remove();
    res.commit();
  }
  session.data.token = 'token';
  user = User.add({name: name, hash: ('made-up' + 'token').md5(), email: name + '@example.invalid'});
  status && (user.status = status);
  return user;
};

var setup = function() {
  users = {
    user: createUser('access-test-user'),
    other: createUser('access-test-other'),
    admin: createUser('access-test-admin', User.PRIVILEGED)
  };
  loginScope = root.loginScope;
  root.loginScope = User.REGULAR;
  res.commit();
};

var cleanup = function() {
  session.logout();
  root.loginScope = loginScope;
  for (var name in users) {
    users[name].deleteMetadata();
    users[name].remove();
  }
};

var isRecent = function(user) {
  return Date.now() - user.accessed < Date.ONEMINUTE;
};

var testNewAccount = function() {
  assertTrue(isRecent(users.user));
};

var testOncePerDay = function() {
  var today = new Date(Date.now() - Date.ONEDAY / 2);
  users.user.accessed = today;
  users.user.recordAccess();
  assertEqual(users.user.accessed.getTime(), today.getTime());
  users.user.accessed = old;
  users.user.recordAccess();
  assertTrue(isRecent(users.user));
  users.user.accessed = null;
  users.user.recordAccess();
  assertTrue(isRecent(users.user));
};

var testRequest = function() {
  users.user.accessed = old;
  var modified = users.user.modified.getTime();
  session.login(users.user);
  root.onRequest();
  assertTrue(isRecent(users.user));
  // Just using an account does not change it
  assertEqual(users.user.modified.getTime(), modified);
};

var testApi = function() {
  users.user.accessed = old;
  assertThrows(function() {
    Api.getUser('access-test-user', 'wrong');
  });
  assertFalse(isRecent(users.user));
  Api.getUser('access-test-user', 'made-up');
  assertTrue(isRecent(users.user));
};

var testChangesByOthers = function() {
  users.user.accessed = old;
  session.login(users.admin);
  users.user.update({email: 'new@example.invalid', status: User.TRUSTED});
  assertEqual(users.user.status, User.TRUSTED);
  assertFalse(isRecent(users.user));
};

var testVisibility = function() {
  users.user.accessed = old;
  var render = function(viewer) {
    viewer ? session.login(viewer) : session.logout();
    return users.user.renderSkinAsString(createSkin('<% user.accessed yyyy %>')).trim();
  };
  assertEqual(render(users.user), '2020');
  assertEqual(render(users.admin), '2020');
  assertEqual(render(users.other), '');
  assertEqual(render(null), '');
};
