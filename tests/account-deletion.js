// Tests the deletion of accounts: what is removed, what stays as a placeholder and what is not affected.
//
// Creates its own accounts and content and removes them again. Only run it in a test installation.

var tests = [
  'testContentOnSitesOfOthers',
  'testExistingPlaceholdersStay',
  'testOwnSiteIsRemoved',
  'testSharedSiteStays',
  'testEverySiteGoesToItsOwnOwner',
  'testAccountData',
  'testRoleOfManagement'
];

var site, ownSite, users;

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
    owner: createUser('account-test-owner', User.TRUSTED),
    author: createUser('account-test-author'),
    reader: createUser('account-test-reader'),
    admin: createUser('account-test-admin', User.PRIVILEGED)
  };
  // An aborted test run can leave the site behind
  var leftover = Site.getByName('account-test-deletion');
  leftover && Site.remove.call(leftover);
  res.commit();
  as(users.owner);
  leftover = Site.getByName('account-test-own');
  leftover && Site.remove.call(leftover);
  res.commit();
  site = Site.add({name: 'account-test-deletion', title: 'Test'}, users.owner);
  Membership.add(users.owner, Membership.OWNER, site);
  Membership.add(users.author, Membership.CONTRIBUTOR, site);
  Membership.add(users.reader, Membership.SUBSCRIBER, site);
  site.mode = Site.PUBLIC;
  site.commentMode = Site.ENABLED;
  as(users.owner);
  res.commit();
};

var cleanup = function() {
  as(users.admin);
  site && Site.remove.call(site);
  ownSite && Site.getById(ownSite._id) && Site.remove.call(ownSite);
  session.logout();
};

var getMime = function(name, width) {
  var image = new java.awt.image.BufferedImage(width || 200, 50, java.awt.image.BufferedImage.TYPE_INT_RGB);
  var out = new java.io.ByteArrayOutputStream;
  Packages.javax.imageio.ImageIO.write(image, 'png', out);
  return new Packages.helma.util.MimePart(name, out.toByteArray(), 'image/png');
};

var removeAccount = function() {
  // Jobs are running without a user
  as(null);
  User.remove.call(users.author);
  res.commit();
};

var comment = function(user, parent) {
  as(user);
  var item = Comment.add({text: 'Text by ' + user.name}, parent);
  res.commit();
  return item;
};

var testContentOnSitesOfOthers = function() {
  users.author.deletedBy = HopObject.AUTHOR;
  as(users.owner);
  var otherStory = Story.add({title: 'Other', text: 'Other story'}, site, users.owner);
  as(users.author);
  var discussed = Story.add({title: 'Secret', text: 'Secret text'}, site, users.author);
  var lonely = Story.add({title: 'Lonely', text: 'Secret text'}, site, users.author);
  var image = Image.add({file: getMime('picture.png'), name: 'picture'}, site, users.author);
  var file = File.add({file: getMime('document.png'), name: 'document'}, site, users.author);
  var poll = Poll.add({question: 'Secret', title_array: ['a', 'b'], save: Poll.OPEN}, site);
  res.commit();
  var imageFile = image.getFile();
  var thumbnailFile = image.getThumbnailFile();
  var reply = comment(users.reader, discussed);
  var answered = comment(users.author, otherStory);
  var answer = comment(users.reader, answered);
  var unanswered = comment(users.author, otherStory);
  // Only the author has replied to this one
  var monologue = comment(users.author, otherStory);
  var monologueReply = comment(users.author, monologue);
  var ids = [lonely, unanswered, monologue, monologueReply].map(function(item) {
    return [item.constructor, item._id];
  });

  removeAccount();

  [discussed, answered, image, file, poll].forEach(function(item) {
    assertTrue(item.isDeleted());
    assertEqual(item.getDeletedBy(), HopObject.AUTHOR);
  });
  assertEqual(discussed.getAbstract(), '<i>This story was removed by the author.</i>');
  ids.forEach(function(item) {
    assertNull(item[0].getById(item[1]));
  });
  assertFalse(imageFile.exists());
  assertFalse(thumbnailFile.exists());
  assertEqual(reply.text, 'Text by account-test-reader');
  assertEqual(answer.text, 'Text by account-test-reader');
  assertEqual(discussed.comments.size(), 1);
  assertEqual(answered.size(), 1);
  assertEqual(otherStory.text, 'Other story');
  assertFalse(otherStory.isDeleted());
};

var testExistingPlaceholdersStay = function() {
  as(users.owner);
  var story = Story.add({title: 'Other', text: 'Other story'}, site, users.owner);
  var rude = comment(users.author, story);
  var reply = comment(users.reader, rude);
  as(users.owner);
  Comment.remove.call(rude);
  res.commit();
  users.author.deletedBy = HopObject.AUTHOR;
  removeAccount();
  assertEqual(rude.getDeletedBy(), HopObject.MODERATOR);
  assertEqual(Comment.getById(reply._id).text, 'Text by account-test-reader');
};

var addOwnSite = function() {
  as(users.author);
  ownSite = Site.add({name: 'account-test-own', title: 'Own'}, users.author);
  Membership.add(users.author, Membership.OWNER, ownSite);
  res.commit();
  return ownSite._id;
};

var testOwnSiteIsRemoved = function() {
  var id = addOwnSite();
  removeAccount();
  assertNull(Site.getById(id));
  assertNotNull(Site.getById(site._id));
};

var testSharedSiteStays = function() {
  var id = addOwnSite();
  as(users.author);
  Membership.add(users.owner, Membership.OWNER, ownSite);
  res.commit();
  removeAccount();
  assertNotNull(Site.getById(id));
  var sql = new Sql;
  sql.retrieve('select creator_id from site where id = $0', id);
  var creatorId;
  sql.traverse(function() {
    creatorId = this.creator_id || this.CREATOR_ID;
  });
  assertEqual(Number(creatorId), Number(users.owner._id));
};

var getCreatorId = function(table, id) {
  var creatorId;
  var sql = new Sql;
  sql.retrieve('select creator_id from $0 where id = $1', table, id);
  sql.traverse(function() {
    creatorId = this.creator_id || this.CREATOR_ID;
  });
  return Number(creatorId);
};

var testEverySiteGoesToItsOwnOwner = function() {
  var items = [];
  [users.owner, users.reader].forEach(function(other, index) {
    as(users.author);
    var shared = Site.add({name: 'account-test-shared-' + index, title: 'Shared'}, users.author);
    Membership.add(users.author, Membership.OWNER, shared);
    Membership.add(other, Membership.OWNER, shared);
    var skin = Skin.add('Site', 'account-test', shared.layout);
    var image = Image.add({file: getMime('layout.png'), name: 'layout'}, shared.layout, users.author);
    res.commit();
    items.push({site: shared, skin: skin, image: image, layout: shared.layout, owner: Number(other._id)});
  });
  items.forEach(function(item) {
    ['site', 'layout', 'skin', 'image'].forEach(function(table) {
      assertEqual(getCreatorId(table, item[table]._id), Number(users.author._id));
    });
  });
  removeAccount();
  var results = items.map(function(item) {
    return ['site', 'layout', 'skin', 'image'].map(function(table) {
      return getCreatorId(table, item[table]._id) === item.owner;
    }).join();
  });
  items.forEach(function(item) {
    Site.remove.call(item.site);
  });
  res.commit();
  assertEqual(results.join(' '), 'true,true,true,true true,true,true,true');
};

var testAccountData = function() {
  users.author.notes = 'Secret notes';
  users.author.url = 'https://example.invalid';
  res.commit();
  var count = function() {
    var names = [];
    var sql = new Sql;
    sql.retrieve("select name from metadata where parent_type = 'User' and parent_id = $0 order by name", users.author._id);
    sql.traverse(function() {
      names.push(this.name || this.NAME);
    });
    return names.join();
  };
  assertTrue(count().indexOf('url') > -1);
  removeAccount();
  assertEqual(count(), 'deleted');
  assertEqual(users.author.name, 'account-test-author');
  assertEqual(users.author.email, '');
  ['hash', 'salt', 'notes', 'url'].forEach(function(name) {
    assertNull(users.author.getMetadata(name));
  });
  // The name stays reserved
  assertFalse(root.users.getAccessName('account-test-author') === 'account-test-author');
};

var testRoleOfManagement = function() {
  as(users.owner);
  var story = Story.add({title: 'Other', text: 'Other story'}, site, users.owner);
  var item = comment(users.author, story);
  comment(users.reader, item);
  users.author.deletedBy = null;
  removeAccount();
  assertEqual(item.getDeletedBy(), HopObject.MANAGEMENT);
};
