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
  'testExports',
  'testAllOwnersOfASite',
  'testVotes',
  'testContentWithoutSite',
  'testFailedSiteIsRemovedLater',
  'testArchiveWhichCannotBeRemoved',
  'testStrictSql',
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
  var addLayoutImage = function() {
    var image = Image.add({file: getMime('layout.png'), name: 'layout'}, ownSite.layout, users.author);
    res.commit();
    return image._id;
  };

  // Sites removed earlier have left the images of their layouts behind
  addOwnSite();
  var images = [addLayoutImage()];
  new Sql({strict: true}).execute('update image set parent_id = 2000000000 where id = $0', images[0]);
  Image.getById(images[0]).invalidate();
  addLayoutImage();
  Site.remove.call(ownSite);
  res.commit();
  // Now this only applies to the first one
  assertEqual(count("image where parent_type = 'Layout' and creator_id = $0", users.author._id), 1);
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

var countRows = function(source) {
  var result = 0;
  var sql = new Sql({strict: true});
  sql.retrieve('select count(*) as total from ' + source);
  sql.traverse(function() {
    result = Number(this.total);
  });
  return result;
};

// Everything in the export can be downloaded by anybody knowing the URL
var count = function(source, id) {
  var result = 0;
  var sql = new Sql;
  sql.retrieve('select id from ' + source, id);
  sql.traverse(function() {
    result += 1;
  });
  return result;
};

var testAllOwnersOfASite = function() {
  var id = addOwnSite();
  Membership.add(users.reader, Membership.OWNER, ownSite);
  res.commit();
  assertEqual(ownSite.members.owners.size(), 2);
  User.remove.call(users.author);
  res.commit();
  // The other owner takes over
  assertEqual(count('site where id = $0', id), 1);
  assertEqual(count('site where creator_id = $0', users.reader._id), 1);
  // Now nobody else is left, even if the collection of owners is outdated
  User.remove.call(users.reader);
  res.commit();
  assertEqual(count('site where id = $0', id), 0);
};

var testExports = function() {
  var getArchive = function(url) {
    return new java.io.File(app.appsProperties['static'] + '/export', String(url).split('/').pop());
  };
  var countTempDirs = function() {
    return new java.io.File(java.lang.System.getProperty('java.io.tmpdir')).list().filter(function(name) {
      return name.startsWith('account-test-');
    }).length;
  };
  var amount = countTempDirs();
  addOwnSite();
  Exporter.run(users.author, users.author);
  Exporter.run(ownSite, users.author);
  res.commit();
  assertEqual(countTempDirs(), amount);
  var archives = [getArchive(users.author['export']), getArchive(ownSite['export'])];
  archives.forEach(function(archive) {
    assertTrue(archive.isFile());
  });
  removeAccount();
  archives.forEach(function(archive) {
    assertFalse(archive.exists());
  });
};

var testVotes = function() {
  as(users.owner);
  var poll = Poll.add({question: 'Question', title_array: ['Yes', 'No'], save: Poll.OPEN}, site);
  res.commit();
  [users.author, users.reader].forEach(function(user) {
    as(user);
    poll.vote({choice: poll.get(0)._id});
  });
  res.commit();
  assertEqual(poll.votes.size(), 2);
  removeAccount();
  assertEqual(countRows('vote where creator_id = ' + users.author._id), 0);
  assertEqual(countRows('vote where poll_id = ' + poll._id), 1);
  assertEqual(poll.votes.size(), 1);
};

// There is content of sites which were removed incompletely a long time ago
var testContentWithoutSite = function() {
  var MISSING = 2000000000;
  addOwnSite();
  as(users.author);
  var poll = Poll.add({question: 'Question', title_array: ['Yes', 'No'], save: Poll.OPEN}, site);
  var story = Story.add({title: 'Title', text: 'Text'}, site, users.author);
  var file = File.add({file: getMime('orphan.png'), name: 'orphan'}, site, users.author);
  var image = Image.add({file: getMime('orphan.png'), name: 'orphan', tags: 'orphan'}, site, users.author);
  res.commit();
  as(users.reader);
  poll.vote({choice: poll.get(0)._id});
  res.commit();
  // Removed objects do not have an ID any more
  var layout = ownSite.layout._id, pollId = poll._id, imageId = image._id;
  var sql = new Sql({strict: true});
  sql.execute('update content set site_id = $0 where id = $1', MISSING, story._id);
  sql.execute('update poll set site_id = $0 where id = $1', MISSING, poll._id);
  sql.execute('update file set site_id = $0 where id = $1', MISSING, file._id);
  sql.execute('update image set parent_id = $0 where id = $1', MISSING, image._id);
  sql.execute('update layout set site_id = $0 where id = $1', MISSING, layout);
  res.commit();
  var items = [['content', 'Story', story._id], ['poll', 'Poll', poll._id], ['file', 'File', file._id], ['image', 'Image', image._id], ['layout', 'Layout', layout]];
  [poll, story, file, image, ownSite.layout].forEach(function(item) {
    item.invalidate();
  });
  removeAccount();
  items.forEach(function(item) {
    assertEqual(countRows(item[0] + ' where id = ' + item[2]), 0);
    assertEqual(countRows("metadata where parent_type = '" + item[1] + "' and parent_id = " + item[2]), 0);
  });
  assertEqual(countRows('vote where poll_id = ' + pollId), 0);
  assertEqual(countRows('choice where poll_id = ' + pollId), 0);
  assertEqual(countRows("tag_hub where tagged_type = 'Image' and tagged_id = " + imageId), 0);
  assertTrue(Boolean(users.author.deleted));
};

var testFailedSiteIsRemovedLater = function() {
  var id = addOwnSite();
  as(users.author);
  Story.add({title: 'Title', text: 'Text'}, ownSite, users.author);
  Story.add({title: 'Title', text: 'Text'}, site, users.author);
  res.commit();
  var removeArchive = Exporter.removeArchive;
  var error;
  // This is one of the last steps of removing a site
  Exporter.removeArchive = function(url) {
    if (url === 'made-up') {
      throw Error('Made-up error');
    }
  };
  ownSite['export'] = 'made-up';
  res.commit();
  try {
    removeAccount();
  } catch (ex) {
    error = ex;
  } finally {
    Exporter.removeArchive = removeArchive;
  }
  res.commit();
  assertEqual(String(error), 'Error: Could not remove 1 items of account #' + users.author._id);
  assertFalse(Boolean(users.author.deleted));
  // The site can be found again, and everything else is gone
  assertEqual(countRows('site where id = ' + id), 1);
  assertEqual(countRows("membership where role = 'owner' and site_id = " + id), 1);
  assertEqual(countRows('content where site_id = ' + site._id + ' and creator_id = ' + users.author._id), 0);
  // The next attempt removes the rest
  removeAccount();
  assertEqual(countRows('site where id = ' + id), 0);
  assertEqual(countRows('content where site_id = ' + id), 0);
  assertTrue(Boolean(users.author.deleted));
};

var testArchiveWhichCannotBeRemoved = function() {
  addOwnSite();
  as(users.author);
  Story.add({title: 'Title', text: 'Text'}, site, users.author);
  [users.author, ownSite].forEach(function(target) {
    target['export'] = 'made-up';
    target.job = 'made-up-job';
  });
  res.commit();
  var removeArchive = Exporter.removeArchive;
  var error;
  Exporter.removeArchive = function(url) {
    if (url === 'made-up') {
      throw Error('Made-up error');
    }
  };
  try {
    // A failed export needs to release the job, otherwise the site or account could never be removed
    [users.author, ownSite].forEach(function(target) {
      Exporter.run(target, users.author);
      assertNull(target.job);
      assertTrue(String(target.exportError).indexOf('Made-up error') > -1);
      assertEqual(target['export'], 'made-up');
    });
    ownSite['export'] = null;
    res.commit();
    try {
      removeAccount();
    } catch (ex) {
      error = ex;
    }
  } finally {
    Exporter.removeArchive = removeArchive;
  }
  res.commit();
  // Only the archive is left, and it can still be found
  assertEqual(String(error), 'Error: Could not remove 1 items of account #' + users.author._id);
  assertFalse(Boolean(users.author.deleted));
  assertEqual(users.author['export'], 'made-up');
  assertFalse(Boolean(users.author.email));
  assertEqual(countRows('content where creator_id = ' + users.author._id), 0);
  removeAccount();
  assertNull(users.author['export']);
  assertTrue(Boolean(users.author.deleted));
};

var testStrictSql = function() {
  var getError = function(options, method) {
    try {
      var sql = new Sql(options);
      if (method === 'execute') {
        sql.execute('delete from missing_table');
      } else {
        sql.retrieve('select id from missing_table');
        sql.traverse(function() {});
      }
    } catch (ex) {
      return String(ex);
    }
    return null;
  };
  ['execute', 'retrieve'].forEach(function(method) {
    assertNull(getError({}, method));
    assertNotNull(getError({strict: true}, method));
  });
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
  users.author.accessed = new Date;
  res.commit();
  removeAccount();
  assertEqual(count(), 'deleted');
  assertEqual(users.author.name, 'account-test-author');
  assertEqual(users.author.email, '');
  assertNull(users.author.accessed);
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
