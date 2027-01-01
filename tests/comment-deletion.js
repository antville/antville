// Tests the deletion of comments: placeholders, roles and permissions.
//
// Creates its own accounts and content and removes them again. Only run it in a test installation.

var tests = [
  'testCommentWithoutRepliesIsRemoved',
  'testPlaceholderKeepsReplies',
  'testAuthor',
  'testModerator',
  'testManagement',
  'testAuthorComesFirst',
  'testJobWithoutUser',
  'testRoleCannotBeSubmitted',
  'testContentIsGone',
  'testOldPlaceholders',
  'testPlaceholderPermissions',
  'testPage',
  'testDeletingPlaceholderRemovesThread',
  'testSubmittingTwiceKeepsReplies',
  'testLastReplyRemovesPlaceholders',
  'testOtherRepliesKeepPlaceholder',
  'testRemovingAllCommentsOfUser'
];

var site, story, users;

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
    owner: createUser('test-owner', User.TRUSTED),
    author: createUser('test-author'),
    reader: createUser('test-reader'),
    admin: createUser('test-admin', User.PRIVILEGED)
  };
  // An aborted test run can leave the site behind
  var leftover = Site.getByName('test-deletion');
  leftover && Site.remove.call(leftover);
  res.commit();
  as(users.owner);
  site = Site.add({name: 'test-deletion', title: 'Test'}, users.owner);
  Membership.add(users.owner, Membership.OWNER, site);
  Membership.add(users.author, Membership.SUBSCRIBER, site);
  Membership.add(users.reader, Membership.SUBSCRIBER, site);
  site.mode = Site.PUBLIC;
  site.commentMode = Site.ENABLED;
  as(users.owner);
  story = Story.add({title: 'Story', text: 'Text'}, site, users.owner);
  res.commit();
};

var cleanup = function() {
  // Store everything first, otherwise pending changes are written after their site was removed
  res.commit();
  as(users.admin);
  site && Site.remove.call(site);
  session.logout();
};

var thread = function() {
  as(users.author);
  var comment = Comment.add({title: 'Secret title', text: 'Secret text', custom: 'Secret field'}, story);
  as(users.reader);
  var reply = Comment.add({text: 'Reply'}, comment);
  res.commit();
  return {comment: comment, reply: reply};
};

var render = function(comment) {
  return comment.renderSkinAsString(createSkin('<% this.text %>')).trim();
};

var testCommentWithoutRepliesIsRemoved = function() {
  as(users.author);
  var id = Comment.add({text: 'Lonely'}, story)._id;
  res.commit();
  Comment.remove.call(Comment.getById(id));
  res.commit();
  assertNull(Comment.getById(id));
};

var testPlaceholderKeepsReplies = function() {
  var items = thread();
  as(users.author);
  Comment.remove.call(items.comment);
  assertTrue(items.comment.isDeleted());
  assertEqual(items.comment.size(), 1);
  assertEqual(render(items.reply), 'Reply');
};

var assertRole = function(user, role, text) {
  var comment = thread().comment;
  as(user);
  Comment.remove.call(comment);
  res.commit();
  assertEqual(comment.getDeletedBy(), role);
  // Only the role is stored, not the person
  assertEqual(comment.modifier, users.author);
  assertEqual(render(comment), '<em>' + text + '</em>');
};

var testAuthor = function() {
  assertRole(users.author, HopObject.AUTHOR, 'This comment was removed by the author.');
};

var testModerator = function() {
  assertRole(users.owner, HopObject.MODERATOR, 'This comment was removed by a moderator.');
};

var testManagement = function() {
  assertRole(users.admin, HopObject.MANAGEMENT, 'This comment was removed by the management.');
};

var testAuthorComesFirst = function() {
  as(users.owner);
  var comment = Comment.add({text: 'By the owner'}, story);
  Comment.add({text: 'Reply'}, comment);
  Comment.remove.call(comment);
  assertEqual(comment.getDeletedBy(), HopObject.AUTHOR);
};

var testJobWithoutUser = function() {
  var comment = thread().comment;
  as(null);
  Comment.remove.call(comment, null, HopObject.AUTHOR);
  assertEqual(comment.getDeletedBy(), HopObject.AUTHOR);
  assertEqual(comment.modifier, users.author);
  comment = thread().comment;
  as(null);
  Comment.remove.call(comment);
  assertEqual(comment.getDeletedBy(), HopObject.MANAGEMENT);
};

var testRoleCannotBeSubmitted = function() {
  var comment = thread().comment;
  as(users.owner);
  Comment.remove.call(comment, {role: 'author', deletedBy: 'author'});
  assertEqual(comment.getDeletedBy(), HopObject.MODERATOR);
};

var testContentIsGone = function() {
  var comment = thread().comment;
  as(users.author);
  Comment.remove.call(comment);
  res.commit();
  assertEqual(Object.keys(comment.getMetadata()).join(), 'deletedBy');
  // The metadata of comments has the parent type “Story”, too
  var sql = new Sql;
  sql.retrieve("select name from metadata where parent_type = 'Story' and parent_id = $0", comment._id);
  var names = [];
  sql.traverse(function() {
    names.push(this.name || this.NAME); // H2 returns column names in upper case
  });
  assertEqual(names.join(), 'deletedBy');
  assertEqual(comment.renderSkinAsString(createSkin('<% this.creator %><% this.modifier %><% this.title %>')), '');
};

var testOldPlaceholders = function() {
  var comment = thread().comment;
  comment.deleteMetadata();
  comment.status = Comment.DELETED;
  comment.modifier = users.author;
  assertEqual(render(comment), '<em>This comment was removed by the author.</em>');
  comment.modifier = users.owner;
  assertNull(comment.getDeletedBy());
  assertEqual(render(comment), '<em>This comment was removed.</em>');
};

var testPlaceholderPermissions = function() {
  var comment = thread().comment;
  as(users.author);
  assertTrue(comment.getPermission('edit'));
  assertTrue(comment.getPermission('delete'));
  Comment.remove.call(comment);
  assertFalse(comment.getPermission('edit'));
  assertFalse(comment.getPermission('delete'));
  as(users.owner);
  assertFalse(comment.getPermission('edit'));
  assertTrue(comment.getPermission('delete'));
  as(users.admin);
  assertTrue(comment.getPermission('delete'));
};

var testPage = function() {
  var comment = thread().comment;
  Comment.remove.call(comment, null, HopObject.MODERATOR);
  res.commit();
  as(null);
  res.handlers.membership = User.getMembership();
  res.handlers.layout = site.layout;
  // Lists and links still leave it out
  assertFalse(comment.getPermission('main'));
  assertTrue(comment.isRequestAllowed('main'));
  assertFalse(comment.isRequestAllowed('edit'));
  res.push();
  comment.main_action();
  var page = res.pop();
  assertEqual(res.status, 410);
  res.status = 200;
  assertTrue(page.indexOf('<em>This comment was removed by a moderator.</em>') > -1);
  ['Secret', 'test-author', 'undefined', 'Unhandled'].forEach(function(text) {
    assertEqual(page.indexOf(text), -1);
  });
  // The placeholder is as private as the story and the comments of the site
  story.status = Story.CLOSED;
  assertFalse(comment.isRequestAllowed('main'));
  story.status = Story.PUBLIC;
  site.commentMode = Site.DISABLED;
  assertFalse(comment.isRequestAllowed('main'));
};

var testDeletingPlaceholderRemovesThread = function() {
  var items = thread();
  var ids = [items.comment._id, items.reply._id];
  as(users.owner);
  Comment.remove.call(items.comment);
  res.commit();
  Comment.remove.call(Comment.getById(ids[0]));
  res.commit();
  assertNull(Comment.getById(ids[0]));
  assertNull(Comment.getById(ids[1]));
};

var testSubmittingTwiceKeepsReplies = function() {
  // The second one is the option to remove all comments of a user
  [{proceed: '1'}, {proceed: '1', mode: 'user', confirm: '1'}].forEach(function(options) {
    var items = thread();
    var ids = [items.comment._id, items.reply._id];
    as(users.owner);
    Comment.remove.call(items.comment, {proceed: '1'});
    res.commit();
    assertEqual(Comment.remove.call(Comment.getById(ids[0]), options), items.comment.href());
    res.commit();
    assertTrue(Comment.getById(ids[0]).isDeleted());
    assertEqual(Comment.getById(ids[1]).text, 'Reply');
    assertTrue(items.comment.getConfirmExtra().indexOf('name="placeholder"') > -1);
    Comment.remove.call(Comment.getById(ids[0]), {proceed: '1', placeholder: '1'});
    res.commit();
    assertNull(Comment.getById(ids[0]));
    assertNull(Comment.getById(ids[1]));
  });
};

var testLastReplyRemovesPlaceholders = function() {
  var items = thread();
  as(users.owner);
  var last = Comment.add({text: 'Last'}, items.reply);
  res.commit();
  var ids = [items.comment._id, items.reply._id, last._id];
  Comment.remove.call(items.comment);
  Comment.remove.call(items.reply);
  res.commit();
  assertTrue(items.comment.isDeleted());
  assertTrue(items.reply.isDeleted());
  assertEqual(Comment.remove.call(last), story.href());
  res.commit();
  ids.forEach(function(id) {
    assertNull(Comment.getById(id));
  });
  assertNotNull(Story.getById(story._id));
};

var testOtherRepliesKeepPlaceholder = function() {
  var items = thread();
  as(users.owner);
  var other = Comment.add({text: 'Other'}, items.comment);
  res.commit();
  Comment.remove.call(items.comment);
  Comment.remove.call(items.reply);
  res.commit();
  assertTrue(Comment.getById(items.comment._id).isDeleted());
  assertEqual(items.comment.size(), 1);
  assertEqual(Comment.getById(other._id).text, 'Other');
};

var testRemovingAllCommentsOfUser = function() {
  // Own reply, reply of somebody else, and a single comment
  var items = thread();
  as(users.author);
  var parent = Comment.add({text: 'Parent'}, story);
  var child = Comment.add({text: 'Child'}, parent);
  var single = Comment.add({text: 'Single'}, story);
  res.commit();
  var ids = [parent._id, child._id, single._id];
  as(users.owner);
  // The collection is sorted by date, and comments can have the same one or be imported in any order
  parent.created = new Date(Date.now() + Date.ONEHOUR);
  res.commit();
  single.creator.getMembership().comments.invalidate();
  assertEqual(Comment.remove.call(single, {mode: 'user', confirm: '1'}), story.href());
  res.commit();
  assertTrue(items.comment.isDeleted());
  assertEqual(Comment.getById(items.reply._id).text, 'Reply');
  ids.forEach(function(id) {
    assertNull(Comment.getById(id));
  });
};
