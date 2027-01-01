// Tests logging in to deleted accounts.
//
// Creates its own account and removes it again. Only run it in a test installation.

var tests = [
  'testLogin',
  'testAutoLogin',
  'testBearerToken',
  'testRestoredAccount',
  'testNewPassword'
];

var NAME = 'login-test-user';

var user, loginScope;

var setup = function() {
  HopObject.confirmConstructor(User);
  loginScope = root.loginScope;
  root.loginScope = User.REGULAR;
  session.logout();
  session.data.token = 'token';
  user = User.getByName(NAME) || User.add({
    name: NAME,
    hash: 'login-test-hash',
    email: NAME + '@example.invalid'
  });
  user.hash = 'login-test-hash';
  user.status = User.REGULAR;
  res.handlers.site = root;
  res.commit();
};

var cleanup = function() {
  root.loginScope = loginScope;
  req.cookies[User.COOKIE] = req.cookies[User.HASHCOOKIE] = null;
  session.logout();
  res.commit();
  // Helma could still refer to the record of the hash which was set to null
  user.invalidate();
  user = User.getByName(NAME);
  user.deleteMetadata();
  user.remove();
  res.commit();
};

// The hash is empty or missing if the account was deleted by an earlier version or is already emptied
var forEachHash = function(callback) {
  ['login-test-hash', String.EMPTY, null].forEach(function(hash) {
    user.hash = hash;
    callback();
  });
};

var login = function() {
  return User.login({name: NAME, digest: user.getDigest(session.data.token)});
};

var testLogin = function() {
  assertEqual(login(), user);
  session.logout();
  session.data.token = 'token';
  user.status = User.DELETED;
  forEachHash(function() {
    assertThrows(login);
    assertNull(session.user);
  });
};

var testAutoLogin = function() {
  req.cookies[User.COOKIE] = NAME;
  req.cookies[User.HASHCOOKIE] = User.getAutoLoginHash(user.hash);
  User.autoLogin();
  assertEqual(session.user, user);
  session.logout();
  user.status = User.DELETED;
  forEachHash(function() {
    req.cookies[User.HASHCOOKIE] = User.getAutoLoginHash(user.hash);
    User.autoLogin();
    assertNull(session.user);
  });
};

var testBearerToken = function() {
  var verify = function() {
    return User.verifyBearerToken(JSON.stringify(User.getBearerToken(user, root.href())));
  };
  assertEqual(verify(), user);
  user.status = User.DELETED;
  forEachHash(function() {
    assertNull(verify());
  });
};

var testRestoredAccount = function() {
  // The hash is not restored together with the account
  [String.EMPTY, null].forEach(function(hash) {
    user.hash = hash;
    assertThrows(login);
    assertNull(session.user);
    assertNull(User.verifyBearerToken(JSON.stringify(User.getBearerToken(user, root.href()))));
  });
  user.hash = 'login-test-hash';
  assertEqual(login(), user);
};

var testNewPassword = function() {
  // Emptying an account removes the salt, too
  user.deleteMetadata('hash', 'salt');
  res.commit();
  user.invalidate();
  user = User.getByName(NAME);
  user.setPassword('new password');
  res.commit();
  assertTrue(Boolean(user.salt));
  // This is what the browser does with the response of salt.txt
  var digest = (('new password' + user.salt).md5() + session.data.token).md5();
  assertEqual(User.login({name: NAME, digest: digest}), user);
  var salt = user.salt;
  user.setPassword('new password');
  assertFalse(user.salt === salt);
};
