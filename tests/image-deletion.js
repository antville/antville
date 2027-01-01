// Tests the deletion of images: files, placeholders, roles, permissions, lists and replacement.
//
// Creates its own accounts and content and removes them again. Only run it in a test installation.

var tests = [
  'testFilesAndContentAreGone',
  'testFilesOutsideOfDirectoryAreKept',
  'testRoles',
  'testMacro',
  'testDefaultImages',
  'testLinksOfPlaceholder',
  'testFallback',
  'testReplacementFromUrl',
  'testSizeOfPlaceholder',
  'testUrlInText',
  'testPermissions',
  'testAuthorsCannotRemoveModeratedPlaceholder',
  'testPlaceholderIsNotListed',
  'testPage',
  'testReplacement',
  'testInvalidReplacementKeepsPlaceholder',
  'testAuthorsCanOnlyReplaceTheirOwnDeletions',
  'testNameOfExistingImageIsNotReplaced',
  'testLayoutImagesAreRemoved',
  'testFilesOutsideOfLayoutAreKept',
  'testFilesOutsideOfLayoutAreNotExported',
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
  // Only the size is kept
  assertEqual(Object.keys(image.getMetadata()).sort().join(), 'deletedBy,height,thumbnailHeight,thumbnailWidth,width');
};

var testFilesOutsideOfDirectoryAreKept = function() {
  var outside = site.getStaticFile('outside.png');
  getMime('outside.png').writeToFile(outside.getParent(), outside.getName());
  assertTrue(outside.exists());

  var deleted = create('outside-deleted');
  var file = deleted.getFile();
  deleted.thumbnailName = '../outside.png';
  res.commit();
  assertTrue(deleted.getThumbnailFile().exists());
  remove(deleted, users.author);
  assertTrue(deleted.isDeleted());
  assertFalse(file.exists());
  assertTrue(outside.exists());

  var replaced = create('outside-replaced');
  file = replaced.getFile();
  replaced.thumbnailName = '../outside.png';
  res.commit();
  as(users.author);
  replaced.update({file: getMime('new.png')});
  res.commit();
  assertFalse(file.exists());
  assertTrue(replaced.getFile().exists());
  assertTrue(outside.exists());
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
    assertTrue(html.indexOf('<span class="av-image-placeholder') > -1);
    assertTrue(html.indexOf('title="This image was removed by the author."') > -1);
    assertTrue(html.indexOf('>This image was removed by the author.</span>') > -1);
    assertEqual(html.indexOf('<img'), -1);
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
    assertEqual(html.indexOf('pixel.gif'), -1);
    assertEqual(html.indexOf('openPopup'), -1);
  });
};

var testFallback = function() {
  var other = create('other');
  remove(create('fallen'), users.author);
  assertTrue(render('<% image fallen fallback=other %>').indexOf(encodeURI(other.getUrl())) > -1);
  // Without a usable fallback the placeholder is displayed
  assertTrue(render('<% image fallen fallback=missing %>').indexOf('removed by the author') > -1);
  // It is about the original image, even if the fallback was deleted as well
  remove(other, users.owner);
  assertTrue(render('<% image fallen fallback=other %>').indexOf('removed by the author') > -1);
  assertTrue(render('<% image missing fallback=other %>').indexOf('removed by a moderator') > -1);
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

var testSizeOfPlaceholder = function() {
  var getStyle = function(source) {
    return (render(source).match(/style="([^"]*)"/) || [])[1];
  };
  // The image is 200 pixels wide and 50 pixels high, the thumbnail 100 and 25
  remove(create('sized'), users.author);
  assertEqual(getStyle('<% image sized %>'), 'width: 200px; aspect-ratio: 200 / 50;');
  assertEqual(getStyle('<% image sized box %>'), 'width: 200px; aspect-ratio: 200 / 50;');
  assertEqual(getStyle('<% image sized width=400 %>'), 'width: 400px; aspect-ratio: 400 / 100;');
  assertEqual(getStyle('<% image sized height=100 %>'), 'width: 400px; height: 100px;');
  assertEqual(getStyle('<% image sized width=300 height=90 %>'), 'width: 300px; height: 90px;');
  assertEqual(getStyle('<% image sized width="1px; color: red" %>'), 'width: 200px; aspect-ratio: 200 / 50;');
  assertEqual(getStyle('<% image sized thumbnail %>'), 'width: 100px; aspect-ratio: 100 / 25; line-height: 23px;');
  assertTrue(render('<% image sized thumbnail %>').indexOf('av-image-placeholder-small') > -1);
  assertEqual(render('<% image sized %>').indexOf('av-image-placeholder-small'), -1);
  // Without a thumbnail the image itself is displayed
  as(users.author);
  var small = Image.add({file: getMime('small.png', 80), name: 'small'}, site, users.author);
  res.commit();
  remove(small, users.author);
  assertEqual(getStyle('<% image small thumbnail %>'), 'width: 80px; aspect-ratio: 80 / 50;');
  // The size is unknown if the image was deleted earlier
  small.deleteMetadata('width', 'height');
  res.commit();
  assertEqual(getStyle('<% image small %>'), '');
};

var testUrlInText = function() {
  var image = create('address');
  as(users.author);
  var story = Story.add({title: 'Title', text: 'Text'}, site, users.author);
  var format = function(text) {
    return story.format_filter(text, {}, 'markdown').trim();
  };
  var source = '<img src="<% image address url %>" alt="Old" class="one &quot;two">';
  assertTrue(format(source).indexOf(image.fileName) > -1);
  remove(image, users.author);
  as(null);
  var info = 'This image was removed by the author.';
  // The URL needs to be valid wherever there is no way to add more information
  assertTrue(/\/pixel\.gif#image-\d+$/.test(render('<% image address url %>')));

  var html = format(source);
  assertTrue(html.indexOf('<span class="av-image-placeholder one &quot;two" style="width: 200px; aspect-ratio: 200 / 50;" title="' + info + '">' + info + '</span>') > -1);
  assertEqual(html.indexOf('<img'), -1);
  assertEqual(html.indexOf('Old'), -1);
  assertTrue(format('<img src="<% image address url %>" width="100" height="60">').indexOf('style="width: 100px; height: 60px;"') > -1);

  // Everything which defines the size or the position is kept
  var size = 'width: 200px; aspect-ratio: 200 / 50; ';
  assertTrue(format('<img src="<% image address url %>" width="50%">').indexOf('style="' + size + 'width: 50%;"') > -1);
  assertTrue(format('<img src="<% image address url %>" align="Left">').indexOf('style="' + size + 'float: left;"') > -1);
  assertTrue(format('<img src="<% image address url %>" align="middle">').indexOf('style="' + size.trim() + '"') > -1);
  assertTrue(format('<img src="<% image address url %>" style="float: right; width: 90px">').indexOf('style="' + size + 'float: right; width: 90px"') > -1);

  html = format('Before <a href="<% image address url %>" target="_blank">Link</a> &amp; after');
  assertTrue(html.indexOf('Before <span title="' + info + '">Link</span> &amp; after') > -1);

  html = format('<div style="background: url(<% image address url %>)">Background</div>');
  assertTrue(html.indexOf('title="' + info + '"') > -1);
  assertTrue(html.indexOf('>Background</div>') > -1);

  // The default format works in the same way
  assertEqual(story.format_filter('<% image address url %>', {}).indexOf('<span'), -1);
  assertTrue(story.format_filter('<a href="<% image address url %>">Link</a>', {}).indexOf('<span title="' + info + '">Link</span>') > -1);

  // Anything else stays as it is
  create('present');
  ['<a href="https://example.invalid/pixel.gif#image-x">Link</a>', '<p>Unclosed <b>text', '<img src="/static/img/pixel.gif#image-0">',
      '<img src="/static/img/pixel.gif#image-' + site.images.get('present')._id + '">'].forEach(function(text) {
    assertEqual(Image.renderPlaceholders(text), text);
  });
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
  assertEqual(render('<% list images %>').indexOf('av-image-placeholder'), -1);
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

var getArchiveData = function(layout) {
  var bytes = layout.getArchive(layout.getSkinPath()).getData();
  var stream = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(bytes));
  var entry;
  while ((entry = stream.getNextEntry()) !== null) {
    if (String(entry.getName()) === 'data.xml') {
      return String(new java.lang.String(stream.readAllBytes(), 'UTF-8'));
    }
  }
  return null;
};

var getArchiveNames = function(layout) {
  var bytes = layout.getArchive(layout.getSkinPath()).getData();
  var stream = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(bytes));
  var names = [];
  var entry;
  while ((entry = stream.getNextEntry()) !== null) {
    names.push(String(entry.getName()));
  }
  return names;
};

var testFilesOutsideOfLayoutAreNotExported = function() {
  as(users.owner);
  var outside = site.getStaticFile('outside-export.png');
  getMime('outside-export.png').writeToFile(outside.getParent(), outside.getName());
  var image = Image.add({file: getMime('export.png'), name: 'export'}, site.layout, users.owner);
  res.commit();

  var names = getArchiveNames(site.layout);
  assertTrue(names.indexOf('data.xml') > -1);
  assertTrue(names.indexOf(String(image.fileName)) > -1);
  assertTrue(names.indexOf(String(image.thumbnailName)) > -1);
  assertTrue(getArchiveData(site.layout).indexOf(image.thumbnailName) > -1);

  image.thumbnailName = '../outside-export.png';
  res.commit();
  assertTrue(image.getThumbnailFile().exists());
  names = getArchiveNames(site.layout);
  assertTrue(names.indexOf(String(image.fileName)) > -1);
  assertEqual(names.indexOf('outside-export.png'), -1);
  // The import would reject the name
  var data = getArchiveData(site.layout);
  assertTrue(data.indexOf(image.fileName) > -1);
  assertEqual(data.indexOf('outside-export.png'), -1);
};

var testFilesOutsideOfLayoutAreKept = function() {
  as(users.owner);
  var outside = site.getStaticFile('outside-layout.png');
  getMime('outside-layout.png').writeToFile(outside.getParent(), outside.getName());
  var image = Image.add({file: getMime('layout-outside.png'), name: 'layout-outside'}, site.layout, users.owner);
  res.commit();
  assertEqual(image.parent_type, 'Layout');

  var file = image.getFile();
  image.thumbnailName = '../outside-layout.png';
  res.commit();
  assertTrue(image.getThumbnailFile().exists());
  image.update({file: getMime('new.png')});
  res.commit();
  assertFalse(file.exists());
  assertTrue(image.getFile().exists());
  assertTrue(outside.exists());

  file = image.getFile();
  image.thumbnailName = '../outside-layout.png';
  res.commit();
  Image.remove.call(image);
  res.commit();
  assertFalse(file.exists());
  assertTrue(outside.exists());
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
