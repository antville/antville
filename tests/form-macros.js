// Tests what macros reveal. Skins can render any object, including objects of other sites:
// form macros (input, textarea, select, …) only write stored values for users who may edit an object,
// accounts only for themselves and administrators, and never secrets; metadata macros respect their
// read checks; permissions are checked against the site an object belongs to.
//
// Run with jala.Test in a running Antville with the antville-dev data:
// `MH` is the only owner of the public site `concord` and no member of the public site `asthm`;
// `wireless-box` is an account with notes; `anselm` is the only owner of `sh1`, a site with notes;
// `gi` is a closed site without `MH` or `tobi`; `ministr` is a public, blocked site without them;
// `MH` is a subscriber of `exdirk`; `tobi` is an administrator.

var tests = [
  'testSecretsAreNeverWritten',
  'testAccountValues',
  'testNotesOnlyForAdministrators',
  'testValuesOfOtherSitesAreNotWritten',
  'testValuesAreNotWrittenForVisitors',
  'testMetadataRecordsFailClosed',
  'testSkinsCannotReadSecretsOfVisitors',
  'testOwnerGetsStoredValues',
  'testNewObjectsGetDefaults',
  'testTagsStayPublic',
  'testMetadataMacrosRespectReadChecks',
  'testPermissionsUseTheObjectsSite',
  'testMembershipOfAnotherSiteIsNotUsed',
  'testBlockedSitesAreHidden',
  'testMembershipSetByTheCallerKeepsItsUser',
  'testUpdatesSkipCommentsOfClosedStories'
];

var closedSite, blockedSite, subscribedSite, owner, noted, notedOwner, notedSite, admin, site, otherSite, story, closedStory, image, otherImage, file;

var setup = function() {
  owner = User.getByName('MH');
  noted = User.getByName('wireless-box');
  notedOwner = User.getByName('anselm');
  notedSite = Site.getByName('sh1');
  admin = User.getByName('tobi');
  site = Site.getByName('concord');
  otherSite = Site.getByName('asthm');
  closedSite = Site.getById(49);
  blockedSite = Site.getById(52);
  subscribedSite = Site.getById(642);
  story = Story.getById(369951);
  closedStory = Story.getById(1849769);
  otherImage = Image.getById(368021);
  image = site.images.get(0);
  file = site.files.get(0);
  return;
};

var cleanup = function() {
  session.logout();
  return;
};

/**
 * Sets the user and site of the request, as Antville does for each request.
 */
var as = function(user, currentSite) {
  user ? session.login(user) : session.logout();
  res.handlers.site = currentSite || site;
  res.handlers.layout = res.handlers.site.layout;
  res.handlers.membership = user ? Membership.getByName(user.name, res.handlers.site) : null;
  return;
};

var render = function(source) {
  return renderSkinAsString(createSkin(source));
};

var valueOf = function(html) {
  var match = String(html).match(/value="([^"]*)"/);
  return match ? match[1] : null;
};

var testSecretsAreNeverWritten = function() {
  as(owner);
  assertEqual(owner.getFormValue('hash'), '');
  assertEqual(owner.getFormValue('salt'), '');
  assertEqual(owner.getFormValue('HASH '), '');
  as(admin);
  assertEqual(owner.getFormValue('hash'), '');
  assertEqual(owner.getFormValue('salt'), '');
  return;
};

var testAccountValues = function() {
  as(owner);
  assertEqual(owner.getFormValue('email'), owner.email);
  assertEqual(admin.getFormValue('email'), '');
  as(admin);
  assertEqual(owner.getFormValue('email'), owner.email);
  as(null);
  assertEqual(owner.getFormValue('email'), '');
  return;
};

var testNotesOnlyForAdministrators = function() {
  assertTrue(String(noted.notes || '').length > 0);
  assertTrue(String(notedSite.notes || '').length > 0);
  as(noted);
  assertEqual(noted.getFormValue('email'), noted.email);
  assertEqual(noted.getFormValue('notes'), '');
  as(notedOwner, notedSite);
  assertEqual(notedSite.getFormValue('title'), notedSite.title);
  assertEqual(notedSite.getFormValue('notes'), '');
  as(admin, notedSite);
  assertEqual(noted.getFormValue('notes'), noted.notes);
  assertEqual(notedSite.getFormValue('notes'), notedSite.notes);
  return;
};

var testValuesOfOtherSitesAreNotWritten = function() {
  // The owner of `concord` must not see values of `asthm` in the layout of `concord`
  as(owner, site);
  assertEqual(otherSite.getFormValue('title'), '');
  assertEqual(closedStory.getFormValue('text'), '');
  assertEqual(otherImage.getFormValue('name'), '');
  return;
};

var testValuesAreNotWrittenForVisitors = function() {
  as(null, site);
  assertEqual(site.getFormValue('title'), '');
  assertEqual(story.getFormValue('text'), '');
  assertEqual(image.getFormValue('name'), '');
  return;
};

var testMetadataRecordsFailClosed = function() {
  as(owner);
  var record = owner.metadata.get('hash');
  assertNotNull(record);
  assertEqual(record.getFormValue('value'), '');
  return;
};

var testSkinsCannotReadSecretsOfVisitors = function() {
  // `membership` is the visitor’s own membership, so a layout skin reaches the visitor’s account
  as(owner, site);
  assertEqual(valueOf(render('<% membership.user.input hash %>')), '');
  assertEqual(valueOf(render('<% membership.user.input salt %>')), '');
  assertEqual(valueOf(render('<% membership.user.input email %>')), owner.email);
  return;
};

var testOwnerGetsStoredValues = function() {
  as(owner, site);
  assertEqual(site.getFormValue('title'), site.title);
  assertEqual(site.getFormValue('maxImageWidth'), site.imageDimensionLimits[0]);
  assertEqual(story.getFormValue('title'), story.title || story.getMetadata('title'));
  assertEqual(story.getFormValue('tags'), story.getTags().join(Tag.DELIMITER));
  assertEqual(story.getFormValue('status'), story.status);
  assertEqual(image.getFormValue('name'), image.name);
  assertEqual(file.getFormValue('name'), file.name);
  assertEqual(valueOf(render('<% site.input title %>')), encode(site.title));
  as(admin, site);
  assertEqual(site.getFormValue('title'), site.title);
  assertEqual(story.getFormValue('status'), story.status);
  return;
};

var testNewObjectsGetDefaults = function() {
  as(owner, site);
  var newStory = new Story();
  assertEqual(newStory.getFormValue('status'), Story.PUBLIC);
  assertEqual(newStory.getFormValue('commentMode'), Story.OPEN);
  return;
};

var testTagsStayPublic = function() {
  as(null, site);
  res.push();
  story.tags_macro({});
  assertEqual(res.pop(), story.getTags().join(Tag.DELIMITER));
  return;
};

var testMetadataMacrosRespectReadChecks = function() {
  as(notedOwner, notedSite);
  assertEqual(render('<% site.notes %>'), '');
  assertNull(noted.notes_macro());
  as(admin, notedSite);
  assertEqual(render('<% site.notes %>'), notedSite.notes);
  assertEqual(noted.notes_macro(), noted.notes);
  return;
};

var testPermissionsUseTheObjectsSite = function() {
  // `MH` is the owner of `concord`, but has no role on `asthm` and `gi`
  as(owner, site);
  assertEqual(closedSite.mode, Site.CLOSED);
  assertFalse(closedSite.getPermission('main'));
  assertEqual(closedStory.status, Story.CLOSED);
  assertFalse(closedStory.getPermission('main'));
  assertTrue(story.getPermission('main'));
  assertTrue(site.getPermission('main'));
  as(admin, site);
  assertTrue(closedSite.getPermission('main'));
  assertTrue(closedStory.getPermission('main'));
  return;
};

var testMembershipOfAnotherSiteIsNotUsed = function() {
  // Story.macro_filter() switches the site handler, but not the membership handler
  as(owner, site);
  res.handlers.site = otherSite;
  assertFalse(Membership.require(Membership.OWNER, otherSite));
  assertFalse(Membership.require(Membership.OWNER));
  assertEqual(otherSite.getFormValue('title'), '');
  assertFalse(closedStory.getPermission('main'));
  res.handlers.site = site;
  assertTrue(Membership.require(Membership.OWNER, site));
  assertTrue(Membership.require(Membership.OWNER));
  return;
};

var testBlockedSitesAreHidden = function() {
  assertEqual(blockedSite.status, Site.BLOCKED);
  assertEqual(blockedSite.mode, Site.PUBLIC);
  as(owner, site);
  assertFalse(blockedSite.getPermission('main'));
  as(null, site);
  assertFalse(blockedSite.getPermission('main'));
  as(admin, site);
  assertTrue(blockedSite.getPermission('main'));
  return;
};

var testMembershipSetByTheCallerKeepsItsUser = function() {
  // Like Api.constrain(): the membership of a user is set without a session
  as(null, site);
  res.handlers.membership = Membership.getByName(owner.name, site);
  assertTrue(Membership.require(Membership.OWNER));
  assertTrue(Membership.require(Membership.SUBSCRIBER, subscribedSite));
  assertFalse(Membership.require(Membership.OWNER, subscribedSite));
  return;
};

var testUpdatesSkipCommentsOfClosedStories = function() {
  // The newest entry of `claude-macros-1796942108` is a comment of a closed story
  var updatedSite = Site.getById(5930);
  var comment = Comment.getById(2316179);
  assertEqual(comment.story.status, Story.CLOSED);
  assertEqual(updatedSite.stories.union.get(0)._id, comment._id);
  assertTrue(root.updates.list(0, 100).some(function(item) {
    return item._id === updatedSite._id;
  }));
  as(null, site);
  var text = String(comment.text || '');
  assertTrue(text.length > 8);
  var html = render('<% list updates 100 %>');
  assertFalse(html.indexOf(text) > -1);
  return;
};
