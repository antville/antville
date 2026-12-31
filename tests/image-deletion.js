// Tests the deletion of images: files, placeholders, roles, permissions, lists and replacement.
//
// Creates its own accounts and content and removes them again. Only run it in a test installation.

var tests = [
  'testFilesAndContentAreGone',
  'testRoles',
  'testMacro',
  'testDefaultImages',
  'testLinksOfPlaceholder',
  'testFallback',
  'testReplacementFromUrl',
  'testPlaceholderImage',
  'testPermissions',
  'testAuthorsCannotRemoveModeratedPlaceholder',
  'testPlaceholderIsNotListed',
  'testPage',
  'testReplacement',
  'testInvalidReplacementKeepsPlaceholder',
  'testAuthorsCanOnlyReplaceTheirOwnDeletions',
  'testNameOfExistingImageIsNotReplaced',
  'testLayoutImagesAreRemoved',
  'testDeletingPlaceholderRemovesImage'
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
    owner: createUser('image-test-owner', User.TRUSTED),
    author: createUser('image-test-author'),
    reader: createUser('image-test-reader'),
    admin: createUser('image-test-admin', User.PRIVILEGED)
  };
  // An aborted test run can leave the site behind
  var leftover = Site.getByName('image-test-deletion');
  leftover && Site.remove.call(leftover);
  res.commit();
  as(users.owner);
  site = Site.add({name: 'image-test-deletion', title: 'Test'}, users.owner);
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

var getMime = function(name, width) {
  var image = new java.awt.image.BufferedImage(width || 200, 50, java.awt.image.BufferedImage.TYPE_INT_RGB);
  var out = new java.io.ByteArrayOutputStream;
  Packages.javax.imageio.ImageIO.write(image, 'png', out);
  return new Packages.helma.util.MimePart(name, out.toByteArray(), 'image/png');
};

var create = function(name) {
  as(users.author);
  var image = Image.add({file: getMime(name + '.png'), name: name, description: 'Secret text', tags: 'secret-tag'}, site, users.author);
  res.commit();
  return image;
};

var remove = function(image, user) {
  as(user);
  Image.remove.call(image);
  res.commit();
};

var render = function(source) {
  return site.renderSkinAsString(createSkin(source)).trim();
};

var contains = function(collection, item) {
  return collection.list().some(function(other) {
    return other._id === item._id;
  });
};

var testFilesAndContentAreGone = function() {
  var image = create('gone');
  var files = [image.getFile(), image.getThumbnailFile()];
  assertFalse(files[0].getName() === files[1].getName());
  files.forEach(function(file) {
    assertTrue(file.exists());
  });
  remove(image, users.author);
  files.forEach(function(file) {
    assertFalse(file.exists());
  });
  assertTrue(image.isDeleted());
  assertEqual(image.tags.size(), 0);
  assertEqual(Object.keys(image.getMetadata()).join(), 'deletedBy');
};

var testRoles = function() {
  var roles = {
    author: 'This image was removed by the author.',
    owner: 'This image was removed by a moderator.',
    admin: 'This image was removed by the management.'
  };
  for (var name in roles) {
    var image = create('role-' + name);
    remove(image, users[name]);
    assertEqual(image.getPlaceholderText(), roles[name]);
  }
};

var testMacro = function() {
  var image = create('macro');
  assertTrue(render('<% image macro %>').indexOf(image.fileName) > -1);
  remove(image, users.author);
  as(null);
  ['<% image macro %>', '<% image macro thumbnail %>', '<% image macro box %>', '<% image macro popup %>'].forEach(function(source) {
    var html = render(source);
    assertTrue(html.indexOf('src="data:image/svg+xml;base64,') > -1);
    assertTrue(html.indexOf('alt="This image was removed by the author."') > -1);
    assertEqual(html.indexOf('Secret'), -1);
    assertEqual(html.indexOf('images/create'), -1);
  });
};

var testLinksOfPlaceholder = function() {
  var image = create('linked');
  remove(image, users.author);
  ['thumbnail', 'popup', 'box'].forEach(function(mode) {
    var html = render('<% image linked ' + mode + ' %>');
    assertTrue(html.indexOf('href="' + image.href() + '"') > -1);
    assertEqual(html.indexOf('href="data:'), -1);
    assertEqual(html.indexOf('openPopup'), -1);
  });
};

var testFallback = function() {
  var other = create('other');
  remove(create('fallen'), users.author);
  assertTrue(render('<% image fallen fallback=other %>').indexOf(encodeURI(other.getUrl())) > -1);
  // Without a usable fallback the placeholder is displayed
  assertTrue(render('<% image fallen fallback=missing %>').indexOf('src="data:') > -1);
};

var testReplacementFromUrl = function() {
  var original = global.fetchRemoteFile;
  global.fetchRemoteFile = function() {
    return getMime('remote.png');
  };
  try {
    ['', 'named'].forEach(function(name) {
      var image = create(name || 'remote');
      remove(image, users.author);
      as(users.author);
      var other = Image.add({name: name, file_origin: 'https://example.invalid/path/remote.png?size=1'}, site, users.author);
      res.commit();
      assertEqual(other._id, image._id);
      assertFalse(other.isDeleted());
    });
  } finally {
    global.fetchRemoteFile = original;
  }
};

var testDefaultImages = function() {
  ['', ' thumbnail', ' popup'].forEach(function(mode) {
    var html = render('<% image /big.gif' + mode + ' %>');
    assertTrue(html.indexOf('/img/big.gif"') > -1);
  });
};

var testPlaceholderImage = function() {
  var image = create('svg');
  remove(image, users.author);
  var url = encodeURI(image.getUrl());
  var svg = new java.lang.String(java.util.Base64.getDecoder().decode(url.split(',')[1]), 'utf-8');
  assertTrue(String(svg).indexOf('>This image was removed by the author.</text>') > -1);
  // Throws an error if the image is not well-formed
  Packages.javax.xml.parsers.DocumentBuilderFactory.newInstance().newDocumentBuilder()
      .parse(new java.io.ByteArrayInputStream(svg.getBytes('utf-8')));
};

var testPermissions = function() {
  var image = create('permissions');
  assertTrue(Boolean(image.getPermission('edit')));
  remove(image, users.author);
  Object.keys(users).forEach(function(name) {
    as(users[name]);
    assertTrue(image.getPermission('main'));
    assertFalse(Boolean(image.getPermission('edit')));
    assertEqual(image.getPermission('delete'), name !== 'reader');
  });
};

var testAuthorsCannotRemoveModeratedPlaceholder = function() {
  ['owner', 'admin'].forEach(function(name) {
    var image = create('moderated-placeholder-' + name);
    remove(image, users[name]);
    as(users.author);
    assertFalse(image.getPermission('delete'));
    as(users.owner);
    assertTrue(image.getPermission('delete'));
  });
};

var testPlaceholderIsNotListed = function() {
  var image = create('listed');
  var membership = Membership.getByName(users.author.name, site);
  assertTrue(contains(site.images.available, image));
  assertTrue(contains(membership.images, image));
  remove(image, users.author);
  assertFalse(contains(site.images.available, image));
  assertFalse(contains(membership.images, image));
  assertEqual(render('<% list images %>').indexOf('data:image'), -1);
  // The macro still finds it
  assertEqual(site.images.get('listed')._id, image._id);
};

var testPage = function() {
  var image = create('page');
  remove(image, users.owner);
  as(null);
  res.handlers.membership = User.getMembership();
  res.handlers.layout = site.layout;
  res.push();
  image.main_action();
  var page = res.pop();
  assertEqual(res.status, 410);
  res.status = 200;
  assertTrue(/<title>[^<]*This image was removed by a moderator\./.test(page));
  ['Secret', 'image-test-author', 'undefined', 'Unhandled'].forEach(function(text) {
    assertEqual(page.indexOf(text), -1);
  });
};

var testReplacement = function() {
  var image = create('replaced');
  remove(image, users.author);
  as(users.owner);
  var other = Image.add({file: getMime('replaced.png', 80), description: 'New'}, site, users.owner);
  res.commit();
  assertEqual(other._id, image._id);
  assertEqual(other.name, 'replaced');
  assertFalse(other.isDeleted());
  assertNull(other.getMetadata('deletedBy'));
  assertEqual(other.creator, users.owner);
  assertEqual(other.width, 80);
  assertTrue(other.getFile().exists());
  assertTrue(contains(site.images.available, other));
  assertTrue(render('<% image replaced %>').indexOf(other.fileName) > -1);
};

var testInvalidReplacementKeepsPlaceholder = function() {
  var image = create('invalid');
  remove(image, users.author);
  as(users.owner);
  assertThrows(function() {
    var bytes = new java.lang.String('This is no image').getBytes();
    Image.add({name: 'invalid', file: new Packages.helma.util.MimePart('invalid.txt', bytes, 'text/plain')}, site, users.owner);
  });
  // Browsers submit an empty file if none was chosen
  assertThrows(function() {
    var bytes = new java.lang.String('').getBytes();
    Image.add({name: 'invalid', file: new Packages.helma.util.MimePart('', bytes, 'application/octet-stream')}, site, users.owner);
  });
  res.commit();
  assertTrue(image.isDeleted());
  assertEqual(image.getDeletedBy(), HopObject.AUTHOR);
  assertEqual(image.creator, users.author);
};

var testAuthorsCanOnlyReplaceTheirOwnDeletions = function() {
  var image = create('own');
  remove(image, users.author);
  assertEqual(create('own')._id, image._id);
  ['owner', 'admin'].forEach(function(name) {
    image = create('moderated-' + name);
    remove(image, users[name]);
    var other = create('moderated-' + name);
    assertFalse(other._id === image._id);
    assertFalse(other.name === image.name);
    assertTrue(image.isDeleted());
  });
};

var testNameOfExistingImageIsNotReplaced = function() {
  var image = create('existing');
  var other = create('existing');
  assertFalse(image._id === other._id);
  assertFalse(image.name === other.name);
};

var testLayoutImagesAreRemoved = function() {
  as(users.owner);
  var image = Image.add({file: getMime('layout.png'), name: 'layout'}, site.layout, users.owner);
  var id = image._id;
  var file = image.getFile();
  res.commit();
  assertEqual(image.parent_type, 'Layout');
  Image.remove.call(image);
  res.commit();
  assertFalse(file.exists());
  assertNull(Image.getById(id));
};

var testDeletingPlaceholderRemovesImage = function() {
  var image = create('twice');
  var id = image._id;
  remove(image, users.author);
  remove(Image.getById(id), users.owner);
  assertNull(Image.getById(id));
};
