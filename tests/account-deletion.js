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
  'testRoleOfManagement',
  'testFailedJobIsRepeated',
  'testOrphanedComments',
  'testCancelledDeletion',
  'testJobWhichCannotBeStored'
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
  // Store everything first, otherwise pending changes are written after their site was removed
  res.commit();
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
  var count = function(source, id) {
    var result = 0;
    var sql = new Sql;
    sql.retrieve('select id from ' + source, id);
    sql.traverse(function() {
      result += 1;
    });
    return result;
  };
  var addLayoutImage = function() {
    var image = Image.add({file: getMime('layout.png'), name: 'layout'}, ownSite.layout, users.author);
    res.commit();
    return image._id;
  };

  // The site was already removed earlier, but the image of its layout is still there
  addOwnSite();
  var images = [addLayoutImage()];
  Site.remove.call(ownSite);
  res.commit();
  assertEqual(count('image where id = $0', images[0]), 1);

  var id = addOwnSite();
  images.push(addLayoutImage());
  removeAccount();
  images.forEach(function(imageId) {
    assertEqual(count('image where id = $0', imageId), 0);
    assertEqual(count("metadata where parent_type = 'Image' and parent_id = $0", imageId), 0);
  });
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

var getUserId = function(table, id, column) {
  var userId;
  var sql = new Sql;
  sql.retrieve('select $0 as user_id from $1 where id = $2', column, table, id);
  sql.traverse(function() {
    userId = this.user_id || this.USER_ID;
  });
  return Number(userId);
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
      assertEqual(getUserId(table, item[table]._id, 'creator_id'), Number(users.author._id));
    });
  });
  removeAccount();
  var results = items.map(function(item) {
    return ['site', 'layout', 'skin', 'image'].map(function(table) {
      return getUserId(table, item[table]._id, 'creator_id') === item.owner &&
          getUserId(table, item[table]._id, 'modifier_id') !== Number(users.author._id);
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

var testFailedJobIsRepeated = function() {
  as(users.author);
  var poll = Poll.add({question: 'Secret', title_array: ['a', 'b'], save: Poll.OPEN}, site);
  var file = File.add({file: getMime('failed.png'), name: 'failed'}, site, users.author);
  // The same as in User.delete_action()
  users.author.status = User.DELETED;
  users.author.deleted = null;
  users.author.deletedBy = HopObject.AUTHOR;
  users.author.notes = 'Secret notes';
  res.commit();
  as(null);
  var process = function() {
    Admin.purgeAccounts();
    res.commit();
    Admin.dequeue();
    res.commit();
  };
  var remove = Poll.remove;
  Poll.remove = function() {
    throw Error('Made-up error');
  };
  try {
    process();
  } finally {
    Poll.remove = remove;
  }
  // Everything else is gone nevertheless
  assertFalse(poll.isDeleted());
  assertTrue(file.isDeleted());
  assertEqual(users.author.email, '');
  assertNull(users.author.notes);
  assertNull(users.author.job);
  assertFalse(Boolean(users.author.deleted));
  process();
  assertTrue(poll.isDeleted());
  assertEqual(poll.getDeletedBy(), HopObject.AUTHOR);
  assertTrue(Boolean(users.author.deleted));
};

var testOrphanedComments = function() {
  as(users.owner);
  var stories = [1, 2].map(function(number) {
    return Story.add({title: 'Story ' + number, text: 'Text'}, site, users.owner);
  });
  res.commit();
  // The story of the first comment and the parent of the second one are going to be removed
  var withoutStory = comment(users.author, stories[0]);
  var parent = comment(users.reader, stories[1]);
  var withoutParent = comment(users.author, parent);
  var ids = [withoutStory._id, withoutParent._id];
  var sql = new Sql;
  sql.execute('delete from content where id in ($0, $1)', stories[0]._id, parent._id);
  sql.execute("delete from metadata where parent_type = 'Story' and parent_id in ($0, $1)", stories[0]._id, parent._id);
  app.clearCache();
  users.author = User.getByName('account-test-author');
  ids.forEach(function(id) {
    assertNotNull(Comment.getById(id));
  });
  assertNull(Comment.getById(ids[0]).story);
  assertNull(Comment.getById(ids[1]).parent);
  removeAccount();
  ids.forEach(function(id) {
    assertNull(Comment.getById(id));
  });
};

var testCancelledDeletion = function() {
  var user = users.author;
  user.status = User.DELETED;
  user.deletedBy = HopObject.AUTHOR;
  res.commit();
  as(users.admin);
  user.update({email: 'author@example.invalid', status: User.REGULAR});
  assertEqual(user.status, User.REGULAR);
  assertNull(user.deletedBy);
};

// A result rejected by the database must not block the jobs behind it
var testJobWhichCannotBeStored = function() {
  as(users.owner);
  var getNames = function() {
    return Admin.getJobs().map(function(file) {
      return String(file.getName());
    });
  };
  var first = String(Admin.queue(users.author, 'export', users.owner));
  var second = String(Admin.queue(users.reader, 'export', users.owner));
  new java.io.File(Admin.queue.dir, first).setLastModified(Date.now() - Date.ONEHOUR);
  res.commit();
  var run = Exporter.run;
  var isRejected = true;
  var processed = [];
  Exporter.run = function(target) {
    processed.push(target._id);
    target.setMetadata('test', 'processed');
    if (isRejected && target._id === users.author._id) {
      target.email = new Array(1000).join('x');
    }
  };
  try {
    Admin.dequeue();
    assertEqual(processed.join(), [users.author._id, users.reader._id].join());
    assertTrue(getNames().indexOf(first) > -1);
    assertEqual(getNames().indexOf(second), -1);
    assertEqual(users.reader.getMetadata('test'), 'processed');
    assertTrue(users.author.email.length < 100);
    // The job is processed again
    isRejected = false;
    Admin.dequeue();
    assertEqual(getNames().indexOf(first), -1);
    assertEqual(users.author.getMetadata('test'), 'processed');
  } finally {
    Exporter.run = run;
    new java.io.File(Admin.queue.dir, first)['delete']();
    new java.io.File(Admin.queue.dir, second)['delete']();
  }
};
