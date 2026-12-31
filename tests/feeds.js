// Tests which stories and comments are part of the feeds.
//
// Creates its own accounts and content and removes them again. Only run it in a test installation.

var tests = [
  'testPublicStory',
  'testClosedStory',
  'testClosedComments',
  'testDisabledComments',
  'testAmountOfItems',
  'testNewestItem',
  'testManySkippedComments'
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
    owner: createUser('feed-test-owner', User.TRUSTED),
    author: createUser('feed-test-author'),
    reader: createUser('feed-test-reader'),
    admin: createUser('feed-test-admin', User.PRIVILEGED)
  };
  // An aborted test run can leave the site behind
  var leftover = Site.getByName('feed-test-deletion');
  leftover && Site.remove.call(leftover);
  res.commit();
  as(users.owner);
  site = Site.add({name: 'feed-test-deletion', title: 'Test'}, users.owner);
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
  session.logout();
};

var create = function(name) {
  as(users.author);
  var story = Story.add({title: name, text: 'Story ' + name}, site, users.author);
  as(users.reader);
  Comment.add({text: 'Comment ' + name}, story);
  res.commit();
  return story;
};

var getFeed = function(action) {
  as(null);
  ['union', 'recent', 'comments'].forEach(function(name) {
    site.stories[name].invalidate();
  });
  res.push();
  site[action + '_xml_action']();
  return res.pop();
};

var contains = function(action, text) {
  return getFeed(action).indexOf(text) > -1;
};

var testPublicStory = function() {
  create('one');
  assertTrue(contains('rss', 'Story one'));
  assertTrue(contains('rss', 'Comment one'));
  assertTrue(contains('stories', 'Story one'));
  assertTrue(contains('comments', 'Comment one'));
};

var testClosedStory = function() {
  create('one');
  create('two').status = Story.CLOSED;
  res.commit();
  ['rss', 'stories', 'comments'].forEach(function(action) {
    assertFalse(contains(action, 'Story two'));
    assertFalse(contains(action, 'Comment two'));
  });
  assertTrue(contains('rss', 'Comment one'));
};

var testAmountOfItems = function() {
  // The feed is filled up with older items
  for (var i = 0; i < 15; i += 1) {
    create('open-' + i);
  }
  for (i = 0; i < 5; i += 1) {
    create('closed-' + i).status = Story.CLOSED;
  }
  res.commit();
  var feed = getFeed('rss');
  assertEqual(feed.split('<item>').length - 1, 25);
  assertEqual(feed.indexOf('closed-'), -1);
};

// This is the item used by Root.updates_xml_action()
var testNewestItem = function() {
  var open = create('one');
  open.modified = new Date(Date.now() - Date.ONEHOUR);
  open.comments.get(0).modified = new Date(Date.now() - Date.ONEDAY);
  create('two').status = Story.CLOSED;
  res.commit();
  site.stories.union.invalidate();
  assertEqual(site.stories.union.get(0).text, 'Comment two');
  assertEqual(site.stories.getFeedItems(1)[0].text, 'Story one');
};

// The union collection contains 100 items at most, and here all of them are skipped
var testManySkippedComments = function() {
  var old = create('old');
  old.modified = new Date(Date.now() - 2 * Date.ONEDAY);
  old.comments.get(0).modified = new Date(Date.now() - 3 * Date.ONEDAY);
  var pending = create('pending');
  pending.status = 'pending';
  // Some databases only store seconds, so without this the comment could be as new as the skipped ones
  pending.comments.get(0).modified = new Date(Date.now() - 3 * Date.ONEDAY);
  var story = create('long');
  story.modified = new Date(Date.now() - Date.ONEDAY);
  as(users.reader);
  for (var i = 0; i < 100; i += 1) {
    Comment.add({text: 'Skipped comment'}, story);
  }
  story.commentMode = Story.CLOSED;
  res.commit();
  site.stories.union.invalidate();
  assertEqual(site.stories.union.size(), 100);
  // The other collection contains it
  site.stories.recent.invalidate();
  assertTrue(site.stories.recent.list().some(function(item) {
    return item._id === pending._id;
  }));
  var feed = getFeed('rss');
  assertEqual(feed.indexOf('Skipped comment'), -1);
  assertEqual(feed.indexOf('Story pending'), -1);
  assertTrue(feed.indexOf('Story long') > -1);
  assertTrue(feed.indexOf('Story long') < feed.indexOf('Story old'));
  assertEqual(feed.split('Story long</').length, feed.split('Story old</').length);
  assertEqual(site.stories.getFeedItems(1)[0].text, 'Story long');
};

var testClosedComments = function() {
  create('one');
  create('two').commentMode = Story.CLOSED;
  res.commit();
  ['rss', 'comments'].forEach(function(action) {
    assertTrue(contains(action, 'Comment one'));
    assertFalse(contains(action, 'Comment two'));
  });
  assertTrue(contains('rss', 'Story two'));
  var list = site.renderSkinAsString(createSkin('<% list postings %>'));
  assertTrue(list.indexOf('Story two') > -1);
  assertTrue(list.indexOf('Comment one') > -1);
  assertEqual(list.indexOf('Comment two'), -1);
  list = site.renderSkinAsString(createSkin('<% list comments %>'));
  assertTrue(list.indexOf('Comment one') > -1);
  assertEqual(list.indexOf('Comment two'), -1);
};

var testDisabledComments = function() {
  create('one');
  site.commentMode = Site.DISABLED;
  res.commit();
  assertTrue(contains('rss', 'Story one'));
  assertFalse(contains('rss', 'Comment one'));
  assertFalse(contains('comments', 'Comment one'));
};
