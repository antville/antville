// Tests searching for accounts and removing memberships together with an account.
//
// Creates its own accounts and sites and removes them again. Only run it in a test installation.

var tests = [
  'testSearch',
  'testSearchWithSpecialCharacters',
  'testMembershipsOfRemovedAccount'
];

var PREFIX = 'member-test-';

var site, users;

var createUser = function(name) {
  HopObject.confirmConstructor(User);
  var user = User.getByName(PREFIX + name) || User.add({
    name: PREFIX + name,
    hash: 'member-test-hash',
    email: PREFIX + name.replace(/\W/g, '') + '@example.invalid'
  });
  user.status = User.REGULAR;
  return user;
};

// If the name was used in a query without escaping, this one would match nothing, so nothing else can be lost.
// Helma cannot look up names with quotes in H2 databases
var hasQuotes = function() {
  return Sql.dbType === 'mysql';
};

var setup = function() {
  users = ['owner', 'first', 'second', '100%'].map(createUser);
  if (hasQuotes()) {
    users.push(createUser("o'neil"), createUser("' or 1=2 -- "));
  }
  res.commit();
  session.login(users[0]);
  site = Site.getByName(PREFIX + 'site');
  if (site) {
    Site.remove.call(site);
    res.commit();
  }
  site = Site.add({name: PREFIX + 'site', title: 'Test'}, users[0]);
  site.locale = 'en';
  users.forEach(function(user, index) {
    Membership.add(user, index ? Membership.SUBSCRIBER : Membership.OWNER, site);
  });
  res.handlers.site = site;
  res.handlers.membership = Membership.getByName(users[0].name, site);
  res.commit();
};

var cleanup = function() {
  res.commit();
  session.logout();
  Site.remove.call(site);
  res.commit();
  users.forEach(function(user) {
    user.deleteMetadata();
    user.remove();
  });
  res.commit();
};

var search = function(term, limit) {
  return site.members.search(term, limit);
};

var getMembers = function() {
  var names = [];
  var sql = new Sql;
  sql.retrieve('select name from membership where site_id = $0', site._id);
  sql.traverse(function() {
    names.push(this.name);
  });
  return names;
};

var testSearch = function() {
  assertEqual(search(PREFIX + 'first').length, 1);
  assertTrue(search(PREFIX + 'first').result.indexOf(PREFIX + 'first') > -1);
  assertEqual(search(PREFIX + 'fir').length, 0);
  assertEqual(search(PREFIX + 'fir*').length, 1);
  assertEqual(search(PREFIX + '*').length, users.length);
  assertEqual(search(PREFIX + '*', 2).length, 2);
};

var testSearchWithSpecialCharacters = function() {
  // Only the asterisk is a wildcard
  assertEqual(search(PREFIX + '%').length, 0);
  assertEqual(search(PREFIX + 'firs_').length, 0);
  assertEqual(search(PREFIX + '100%').length, 1);
  assertEqual(search("'").length, 0);
  assertEqual(search('\\').length, 0);
  assertEqual(search("\\' or 1=1 -- ").length, 0);
  assertEqual(search("nobody' or '1'='1").length, 0);
  var result = search("nobody' union select parent_id, value, null, null from metadata where name = 'hash' and '1' = '1");
  assertEqual(result.length, 0);
  assertEqual(result.result, '');
  if (hasQuotes()) {
    assertEqual(search(PREFIX + "o'neil").length, 1);
    assertEqual(search(PREFIX + "' or*").length, 1);
  }
};

var testMembershipsOfRemovedAccount = function() {
  var amount = users.length;
  assertEqual(getMembers().length, amount);
  session.logout();
  // Everything is removed one after another; only the membership of the removed account is gone
  users.slice(1).reverse().forEach(function(user) {
    user.status = User.DELETED;
    res.commit();
    User.remove.call(user);
    res.commit();
    amount -= 1;
    assertEqual(getMembers().indexOf(user.name), -1);
    assertEqual(getMembers().length, amount);
  });
  assertEqual(getMembers().join(), String(users[0].name));
};
