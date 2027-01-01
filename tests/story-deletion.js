// Tests the deletion of stories: placeholders, roles, permissions and lists.
//
// Creates its own accounts and content and removes them again. Only run it in a test installation.

var tests = [
  'testStoryWithoutCommentsIsRemoved',
  'testPlaceholderKeepsComments',
  'testRoles',
  'testJobWithoutUser',
  'testContentIsGone',
  'testClosedStory',
  'testHiddenStoryStaysVisible',
  'testPermissions',
  'testPlaceholderIsNotListed',
  'testCommentsStayListed',
  'testFeeds',
  'testPage',
  'testMacros',
  'testStatusCannotBeSubmitted',
  'testDeletingPlaceholderRemovesComments',
  'testSubmittingTwiceKeepsComments',
  'testLastCommentRemovesPlaceholder',
  'testApi',
  'testCommentsCanBeFound',
  'testCompatibilityMacros',
  'testEditingBelowHiddenPlaceholder',
  'testHighlighting',
  'testExport'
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
    owner: createUser('story-test-owner', User.TRUSTED),
    author: createUser('story-test-author'),
    reader: createUser('story-test-reader'),
    admin: createUser('story-test-admin', User.PRIVILEGED)
  };
  // An aborted test run can leave the site behind
  var leftover = Site.getByName('story-test-deletion');
  leftover && Site.remove.call(leftover);
  res.commit();
  as(users.owner);
  site = Site.add({name: 'story-test-deletion', title: 'Test'}, users.owner);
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

var create = function(data) {
  as(users.author);
  data = data || {};
  data.title = 'Secret title';
  data.text = 'Secret text';
  data.tags = 'secret-tag';
  data.custom = 'Secret field';
  var story = Story.add(data, site, users.author);
  as(users.reader);
  var comment = Comment.add({text: 'Comment'}, story);
  res.commit();
  return {story: story, comment: comment};
};

var remove = function(story, user) {
  as(user);
  Story.remove.call(story);
  res.commit();
};

var render = function(item, source) {
  return item.renderSkinAsString(createSkin(source)).trim();
};

var contains = function(collection, item) {
  return collection.list().some(function(other) {
    return other._id === item._id;
  });
};

var testStoryWithoutCommentsIsRemoved = function() {
  as(users.author);
  var story = Story.add({title: 'Lonely'}, site, users.author);
  var id = story._id;
  res.commit();
  remove(story, users.author);
  assertNull(Story.getById(id));
};

var testPlaceholderKeepsComments = function() {
  var items = create();
  remove(items.story, users.author);
  assertTrue(items.story.isDeleted());
  assertEqual(items.story.comments.size(), 1);
  assertEqual(render(items.comment, '<% this.text %>'), 'Comment');
};

var testRoles = function() {
  var roles = {
    author: 'This story was removed by the author.',
    owner: 'This story was removed by a moderator.',
    admin: 'This story was removed by the management.'
  };
  for (var name in roles) {
    var story = create().story;
    remove(story, users[name]);
    assertEqual(render(story, '<% this.text %>'), '<em>' + roles[name] + '</em>');
    assertEqual(story.getTitle(), roles[name]);
    assertEqual(story.getAbstract(), '<i>' + roles[name] + '</i>');
  }
};

var testJobWithoutUser = function() {
  var story = create().story;
  as(null);
  Story.remove.call(story, null, HopObject.AUTHOR);
  res.commit();
  assertEqual(story.getDeletedBy(), HopObject.AUTHOR);
  assertEqual(story.modifier, users.author);
};

var testContentIsGone = function() {
  var story = create().story;
  var id = story._id;
  assertEqual(story.tags.size(), 1);
  remove(story, users.author);
  assertEqual(story.tags.size(), 0);
  assertEqual(Object.keys(story.getMetadata()).join(), 'deletedBy');
  var sql = new Sql;
  sql.retrieve("select name from metadata where parent_type = 'Story' and parent_id = $0", id);
  var names = [];
  sql.traverse(function() {
    names.push(this.name || this.NAME); // H2 returns column names in upper case
  });
  assertEqual(names.join(), 'deletedBy');
};

var getRss = function() {
  as(null);
  site.stories.union.invalidate();
  res.push();
  site.rss_xml_action();
  return res.pop();
};

var testClosedStory = function() {
  var items = create();
  var search = Sql.COMMENT_SEARCH;
  // The original query does not find any comments, see below
  Sql.COMMENT_SEARCH = search.replace('comment.prototype = metadata.parent_type', "metadata.parent_type = 'Story'");
  var isVisible = function() {
    site.stories.comments.invalidate();
    as(null);
    return [
      Boolean(items.story.getPermission('main')),
      Boolean(items.comment.getPermission('main')),
      contains(site.stories.comments, items.comment),
      getRss().indexOf('Comment') > -1,
      site.search(Comment, 'Comment', 50).result.length > 0,
      render(site, '<% list postings %>').indexOf(items.comment.href()) > -1
    ].join();
  };
  try {
    assertEqual(isVisible(), 'true,true,true,true,true,true');
    items.story.status = Story.CLOSED;
    res.commit();
    assertEqual(isVisible(), 'false,false,false,false,false,false');
    remove(items.story, users.author);
    assertTrue(items.story.isDeleted());
    assertEqual(isVisible(), 'false,false,false,false,false,false');
  } finally {
    Sql.COMMENT_SEARCH = search;
  }
  ['author', 'owner', 'admin'].forEach(function(name) {
    as(users[name]);
    assertTrue(Boolean(items.story.getPermission('main')));
  });
  as(users.reader);
  assertFalse(Boolean(items.story.getPermission('main')));
  // Nothing was lost
  assertEqual(Comment.getById(items.comment._id).text, 'Comment');
};

var testHiddenStoryStaysVisible = function() {
  var items = create();
  items.story.mode = Story.HIDDEN;
  remove(items.story, users.author);
  as(null);
  assertTrue(Boolean(items.story.getPermission('main')));
};

var testPermissions = function() {
  var story = create().story;
  remove(story, users.author);
  var actions = ['edit', 'comment', 'status', 'mode'];
  Object.keys(users).forEach(function(name) {
    as(users[name]);
    assertTrue(story.getPermission('main'));
    assertEqual(Boolean(story.getPermission('delete')), name === 'owner' || name === 'admin');
    actions.forEach(function(action) {
      assertFalse(Boolean(story.getPermission(action)));
    });
  });
  as(null);
  assertTrue(story.getPermission('main'));
  assertFalse(Boolean(story.getPermission('delete')));
};

var testPlaceholderIsNotListed = function() {
  var story = create().story;
  ['featured', 'recent', 'union'].forEach(function(name) {
    assertTrue(contains(site.stories[name], story));
  });
  remove(story, users.author);
  ['featured', 'recent', 'union', 'top', 'closed'].forEach(function(name) {
    site.stories[name].invalidate();
    assertFalse(contains(site.stories[name], story));
  });
  // Moderators still find it in the list of all stories
  assertTrue(contains(site.stories, story));
};

var testCommentsStayListed = function() {
  var items = create();
  remove(items.story, users.author);
  site.stories.comments.invalidate();
  assertTrue(contains(site.stories.comments, items.comment));
};

var getFeed = function(collection) {
  collection.invalidate();
  res.push();
  site.renderXml(collection);
  return res.pop();
};

var testFeeds = function() {
  var items = create();
  assertTrue(getFeed(site.stories.union).indexOf('Secret text') > -1);
  assertTrue(getFeed(site.stories.recent).indexOf('Secret text') > -1);
  remove(items.story, users.author);
  [site.stories.union, site.stories.recent].forEach(function(collection) {
    var feed = getFeed(collection);
    assertEqual(feed.indexOf('Secret'), -1);
    assertEqual(feed.indexOf(items.story.href() + '<'), -1);
  });
  // Comments which were not deleted themselves stay in the feed
  assertTrue(getFeed(site.stories.comments).indexOf(items.comment.href() + '<') > -1);
  // A deleted comment with a reply is only a placeholder
  as(users.owner);
  var comment = Comment.add({text: 'Rude comment'}, create().story);
  Comment.add({text: 'Polite reply'}, comment);
  res.commit();
  assertTrue(getFeed(site.stories.comments).indexOf('Rude comment') > -1);
  Comment.remove.call(comment);
  res.commit();
  [site.stories.comments, site.stories.union].forEach(function(collection) {
    var feed = getFeed(collection);
    assertEqual(feed.indexOf(comment.href() + '<'), -1);
    assertTrue(feed.indexOf('Polite reply') > -1);
  });
};

var testPage = function() {
  var story = create().story;
  remove(story, users.owner);
  as(null);
  res.handlers.membership = User.getMembership();
  res.handlers.layout = site.layout;
  res.push();
  story.main_action();
  var page = res.pop();
  assertTrue(page.indexOf('<em>This story was removed by a moderator.</em>') > -1);
  assertTrue(/<title>[^<]*This story was removed by a moderator\./.test(page));
  assertTrue(page.indexOf('Comment') > -1);
  assertEqual(page.indexOf('Secret'), -1);
  assertEqual(page.indexOf('story-test-author'), -1);
  assertEqual(page.indexOf('undefined'), -1);
  assertEqual(page.indexOf('Unhandled'), -1);
};

var testMacros = function() {
  var story = create().story;
  assertEqual(render(story, '<% this.creator %>/<% this.modifier %>/<% this.title %>/<% this.text %>'), 'story-test-author/story-test-author/Secret title/Secret text');
  remove(story, users.owner);
  assertEqual(render(story, '<% this.creator %><% this.modifier %><% this.title %><% this.tags %>'), '');
};

var testStatusCannotBeSubmitted = function() {
  var story = create({status: 'deleted'}).story;
  assertEqual(story.status, Story.PUBLIC);
};

var testDeletingPlaceholderRemovesComments = function() {
  var items = create();
  var ids = [items.story._id, items.comment._id];
  remove(items.story, users.author);
  remove(Story.getById(ids[0]), users.owner);
  assertNull(Story.getById(ids[0]));
  assertNull(Comment.getById(ids[1]));
};

var testSubmittingTwiceKeepsComments = function() {
  var items = create();
  var ids = [items.story._id, items.comment._id];
  as(users.owner);
  assertNull(items.story.getConfirmExtra());
  [1, 2].forEach(function() {
    assertEqual(Story.remove.call(Story.getById(ids[0]), {proceed: '1'}), items.story.href());
    res.commit();
  });
  assertTrue(Story.getById(ids[0]).isDeleted());
  assertEqual(Comment.getById(ids[1]).text, 'Comment');
  // The form of the placeholder removes everything
  assertTrue(items.story.getConfirmExtra().indexOf('name="placeholder"') > -1);
  Story.remove.call(Story.getById(ids[0]), {proceed: '1', placeholder: '1'});
  res.commit();
  assertNull(Story.getById(ids[0]));
  assertNull(Comment.getById(ids[1]));
};

var testLastCommentRemovesPlaceholder = function() {
  var items = create();
  as(users.author);
  var reply = Comment.add({text: 'Reply'}, items.comment);
  res.commit();
  var ids = [items.story._id, items.comment._id, reply._id];
  remove(items.story, users.author);
  as(users.reader);
  Comment.remove.call(items.comment);
  res.commit();
  // Both placeholders are still needed for the reply
  assertNotNull(Story.getById(ids[0]));
  as(users.author);
  assertEqual(Comment.remove.call(reply), site.href());
  res.commit();
  assertNull(Story.getById(ids[0]));
  assertNull(Comment.getById(ids[1]));
  assertNull(Comment.getById(ids[2]));
};

var testApi = function() {
  var items = create();
  var id = items.story._id;
  var membership = Membership.getByName(users.author.name, site);
  assertEqual(Api.getStory(id)._id, id);
  assertTrue(contains(membership.stories, items.story));
  remove(items.story, users.author);
  assertThrows(function() {
    Api.getStory(id);
  });
  assertFalse(contains(membership.stories, items.story));
};

var testCommentsCanBeFound = function() {
  var items = create();
  var search = function() {
    as(users.reader);
    return site.search(Comment, 'Comment', 50).result.some(function(comment) {
      return comment._id === items.comment._id;
    });
  };
  // The query does not find any comments because their metadata has the parent type “Story”;
  // this only tests that comments of deleted stories are treated like all the others
  var query = Sql.COMMENT_SEARCH;
  Sql.COMMENT_SEARCH = query.replace('comment.prototype = metadata.parent_type', "metadata.parent_type = 'Story'");
  try {
    assertTrue(search());
    remove(items.story, users.author);
    assertTrue(search());
  } finally {
    Sql.COMMENT_SEARCH = query;
  }
};

var testCompatibilityMacros = function() {
  var items = create();
  var text = 'This story was removed by the author.';
  as(users.reader);
  assertTrue(render(items.story, '<% story.commentform %>').indexOf('<form') > -1);
  assertTrue(render(items.story, '<% story.commentlink %>').indexOf('<a ') > -1);
  assertTrue(render(items.story, '<% story.content part=text %>').indexOf('Secret text') > -1);
  remove(items.story, users.author);
  as(users.reader);
  assertEqual(render(items.story, '<% story.commentform %>'), '');
  assertEqual(render(items.story, '<% story.commentlink %>'), '');
  assertEqual(render(items.story, '<% story.content part=title %>'), '');
  assertEqual(render(items.story, '<% story.content part=text %>'), text);
  assertTrue(render(items.story, '<% story.summary %>').stripTags().replace(/\s+/g, ' ').indexOf(text) > -1);
};

// Nobody else can see the change, so the site is not updated
var testEditingBelowHiddenPlaceholder = function() {
  var items = create();
  var isUpdated = function(text) {
    var date = site.modified = new Date(Date.now() - Date.ONEDAY);
    as(users.reader);
    // Changes within one hour do not count
    items.comment.modified = date;
    items.comment.update({text: text});
    res.commit();
    return site.modified.getTime() !== date.getTime();
  };
  var text = new Array(20).join('Something else ');
  assertTrue(isUpdated('One ' + text));
  items.story.status = Story.CLOSED;
  assertFalse(isUpdated('Two'));
  remove(items.story, users.author);
  assertTrue(items.story.isDeleted());
  assertFalse(isUpdated('Three ' + text));
};

// Only comments by the author of the story are highlighted
var testHighlighting = function() {
  var items = create();
  // Layouts contain copies of the skins, so this needs to use the original one
  var file = new helma.File(app.appsProperties['repository.0'] || app.dir, 'Comment/Comment.skin');
  var skin = createSkin(file.readAll().split('<% #content %>')[1].split('<% #')[0]);
  var isHighlighted = function(comment) {
    return comment.renderSkinAsString(skin).indexOf('uk-comment-primary') > -1;
  };
  as(users.author);
  var own = Comment.add({text: 'By the author'}, items.story);
  as(users.reader);
  var reply = Comment.add({text: 'Reply'}, items.comment);
  res.commit();
  assertTrue(isHighlighted(own));
  assertFalse(isHighlighted(items.comment));
  as(users.reader);
  Comment.remove.call(items.comment);
  remove(items.story, users.author);
  assertTrue(items.comment.isDeleted());
  assertFalse(isHighlighted(items.comment));
  assertFalse(isHighlighted(reply));
};

var testExport = function() {
  var items = create();
  var other = create();
  other.story.title = 'Still here';
  remove(items.story, users.author);
  as(users.owner);
  var xml = String(new java.lang.String(Exporter.getSiteXml(site), 'utf-8'));
  assertEqual(xml.split('<entry>').length - 1, 1);
  assertTrue(xml.indexOf('Still here') > -1);
};
