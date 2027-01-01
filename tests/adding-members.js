// Tests adding members to a site.
//
// Creates its own accounts and site and removes them again. Only run it in a test installation.

var tests = [
  'testRoles',
  'testForm'
];

var PREFIX = 'adding-test-';

var site, users, mails, sendMail;

var createUser = function(name) {
  HopObject.confirmConstructor(User);
  var user = User.getByName(PREFIX + name) || User.add({
    name: PREFIX + name,
    hash: 'adding-test-hash',
    email: PREFIX + name + '@example.invalid'
  });
  user.status = User.REGULAR;
  return user;
};

var setup = function() {
  mails = [];
  sendMail = global.sendMail;
  global.sendMail = function(recipient) {
    mails.push(recipient);
    return 0;
  };
  users = ['owner', 'new'].map(createUser);
  res.commit();
  session.login(users[0]);
  site = Site.getByName(PREFIX + 'site');
  if (site) {
    Site.remove.call(site);
    res.commit();
  }
  site = Site.add({name: PREFIX + 'site', title: 'Test'}, users[0]);
  site.locale = 'en';
  Membership.add(users[0], Membership.OWNER, site);
  res.handlers.site = site;
  res.handlers.membership = Membership.getByName(users[0].name, site);
  res.commit();
};

var cleanup = function() {
  global.sendMail = sendMail;
  req.queryParams.name = null;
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

var testRoles = function() {
  var name = users[1].name;
  [undefined, '', 'admin'].forEach(function(role) {
    assertThrows(function() {
      site.members.addMembership({name: name, role: role});
    });
  });
  assertNull(site.members.get(name));
  assertThrows(function() {
    site.members.addMembership({name: PREFIX + 'nobody', role: Membership.MANAGER});
  });
  var membership = site.members.addMembership({name: name, role: Membership.MANAGER});
  assertEqual(membership.role, Membership.MANAGER);
  assertEqual(site.members.get(name).role, Membership.MANAGER);
};

var testForm = function() {
  var name = users[1].name;
  req.queryParams.name = name;
  res.push();
  try {
    site.members.add_action();
  } finally {
    var page = res.pop();
  }
  assertTrue(page.indexOf('?name=' + name) > -1);
  assertTrue(/<option value="subscriber" selected/.test(page));
  // Displaying the form neither adds anybody nor sends any message
  res.commit();
  assertNull(site.members.get(name));
  assertEqual(mails.length, 0);
};
