// Tests the import of layout archives: broken ones must not change the current layout.
//
// Creates its own account and sites and removes them again. Only run it in a test installation.

var tests = [
  'testImport',
  'testDamagedData',
  'testMissingVersion',
  'testInvalidFileName',
  'testMissingImage',
  'testMissingDataFile',
  'testFailingPreparation',
  'testFailingSwitch',
  'testFailingCommit',
  'testNoResidue',
  'testLeftoversAreRemoved',
  'testOldLayoutIsNotALeftover',
  'testTemporaryFilesAreRemoved'
];

var source, target, owner;

var addSite = function(name) {
  // An aborted test run can leave the site behind
  var leftover = Site.getByName(name);
  leftover && Site.remove.call(leftover);
  res.commit();
  var site = Site.add({name: name, title: 'Test'}, owner);
  Membership.add(owner, Membership.OWNER, site);
  res.commit();
  return site;
};

var setup = function() {
  session.data.token = 'token';
  HopObject.confirmConstructor(User);
  owner = User.getByName('layout-test-owner') ||
      User.add({name: 'layout-test-owner', hash: 'none', email: 'layout-test-owner@example.invalid'});
  owner.status = User.PRIVILEGED;
  session.login(owner);
  source = addSite('layout-test-source');
  target = addSite('layout-test-target');
  addImage(source, 'imported', 200);
  addImage(target, 'current', 100);
  writeSkin(source, 'imported skin');
  writeSkin(target, 'current skin');
  target.layout.origin = 'http://origin.example.invalid/';
  res.commit();
};

var cleanup = function() {
  // Store everything first, otherwise pending changes are written after their site was removed
  res.commit();
  [source, target].forEach(function(site) {
    site && Site.remove.call(site);
  });
  session.logout();
};

var as = function(site) {
  res.handlers.site = site;
  res.handlers.layout = site.layout;
  res.handlers.membership = Membership.getByName(owner.name, site);
  res.skinpath = site.layout.getSkinPath();
};

var toBytes = function(text) {
  return new java.lang.String(text).getBytes('UTF-8');
};

var addImage = function(site, name, width) {
  as(site);
  var image = new java.awt.image.BufferedImage(width, 50, java.awt.image.BufferedImage.TYPE_INT_RGB);
  var out = new java.io.ByteArrayOutputStream;
  Packages.javax.imageio.ImageIO.write(image, 'png', out);
  var mime = new Packages.helma.util.MimePart(name + '.png', out.toByteArray(), 'image/png');
  Image.add({file: mime, name: name}, site.layout, owner);
  res.commit();
};

var getSkinFile = function(site) {
  return new java.io.File(site.layout.getFile('Site').toString(), 'Site.skin');
};

var writeSkin = function(site, text) {
  var file = getSkinFile(site);
  file.getParentFile().mkdirs();
  java.nio.file.Files.write(file.toPath(), toBytes(text));
};

var readSkin = function(site) {
  return String(new java.lang.String(java.nio.file.Files.readAllBytes(getSkinFile(site).toPath()), 'UTF-8'));
};

// Exports the layout of the source and returns the archive after its entries were changed
var getArchive = function(change) {
  as(source);
  var bytes = source.layout.getArchive(res.skinpath).getData();
  var stream = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(bytes));
  var zip = new helma.Zip;
  var entry;
  while ((entry = stream.getNextEntry()) !== null) {
    var name = String(entry.getName());
    var data = stream.readAllBytes();
    if (change) {
      data = change(name, data);
    }
    data && zip.addData(data, name);
  }
  zip.close();
  var file = java.io.File.createTempFile('antville-layout-test-', '.zip');
  zip.save(file);
  return file;
};

var changeData = function(pattern, replacement) {
  return getArchive(function(name, data) {
    if (name !== 'data.xml') {
      return data;
    }
    var xml = String(new java.lang.String(data, 'UTF-8'));
    var changed = xml.replace(pattern, replacement);
    assertFalse(xml === changed);
    return toBytes(changed);
  });
};

var importInto = function(site, file) {
  var error = null;
  as(site);
  try {
    site.layout.importArchive(file);
  } catch (ex) {
    error = ex;
  } finally {
    file['delete']();
  }
  res.commit();
  return error;
};

var listFiles = function(site) {
  var dir = new java.io.File(site.getStaticFile().toString());
  return new helma.File(dir.toString()).listRecursive().filter(function(path) {
    return new java.io.File(path).isFile();
  }).map(function(path) {
    var bytes = java.nio.file.Files.readAllBytes(new java.io.File(path).toPath());
    return path + ':' + java.util.Arrays.hashCode(bytes);
  }).sort();
};

var queryImages = function(site) {
  var rows = [];
  var sql = new Sql;
  sql.retrieve("select i.id, i.name, m.name as metadata_name, m.value from image i left join metadata m on m.parent_id = i.id and m.parent_type = 'Image' where i.parent_type = 'Layout' and i.parent_id = $0 order by i.id, m.name", site.layout._id);
  sql.traverse(function() {
    rows.push([this.id, this.name, this.metadata_name, this.value].join(':'));
  });
  return rows;
};

// Everything which belongs to a layout: files with their content, records, and the cached objects
var getState = function(site) {
  return JSON.stringify([listFiles(site), queryImages(site), site.layout.images.list().map(function(image) {
    return [image._id, image.name, image.fileName, image.origin, image.width, image.getFile().exists()].join(':');
  }), String(site.layout.origin), String(site.layout.originator)]);
};

var assertUnchanged = function(file) {
  var state = getState(target);
  assertNotNull(importInto(target, file));
  assertEqual(getState(target), state);
};

var testImport = function() {
  assertNull(importInto(target, getArchive()));
  assertEqual(target.layout.images.size(), 1);
  var image = target.layout.images.get(0);
  assertEqual(image.name, 'imported');
  assertEqual(image.width, 200);
  assertTrue(image.getFile().exists());
  assertEqual(readSkin(target), 'imported skin');
  assertEqual(target.layout.origin, source.href());
};

var testDamagedData = function() {
  assertUnchanged(getArchive(function(name, data) {
    return name === 'data.xml' ? toBytes('<?xml version="1.0"?><broken') : data;
  }));
};

var testMissingVersion = function() {
  assertUnchanged(changeData(/<version[^>]*>[^<]*<\/version>/, ''));
};

var testInvalidFileName = function() {
  var name = source.layout.images.get(0).fileName;
  assertUnchanged(changeData(name, '../' + name));
  assertUnchanged(changeData(source.layout.images.get(0).thumbnailName, '../outside.png'));
};

var testMissingImage = function() {
  var fileName = String(source.layout.images.get(0).fileName);
  assertUnchanged(getArchive(function(name, data) {
    return name === fileName ? null : data;
  }));
};

var testMissingDataFile = function() {
  assertUnchanged(getArchive(function(name, data) {
    return name === 'data.xml' ? null : data;
  }));
};

// The type of the image is only found to be unusable when the new layout is being prepared
var testFailingPreparation = function() {
  assertUnchanged(changeData('image/png', 'text/plain'));
};

var failOnCall = function(number, callback) {
  var original = Layout.moveDirectory;
  var count = 0;
  Layout.moveDirectory = function(source, target) {
    count += 1;
    if (count === number) {
      throw Error('Could not move the directory');
    }
    original(source, target);
  };
  try {
    callback();
  } finally {
    Layout.moveDirectory = original;
  }
};

var testFailingSwitch = function() {
  failOnCall(1, function() {
    assertUnchanged(getArchive());
  });
  failOnCall(2, function() {
    assertUnchanged(getArchive());
  });
  // The layout can still be replaced afterwards
  testImport();
};

var testFailingCommit = function() {
  var moveDirectory = Layout.moveDirectory;
  var count = 0;
  Layout.moveDirectory = function(source, target) {
    moveDirectory(source, target);
    count += 1;
    if (count === 2) {
      throw Error('Everything was moved, but nothing is stored yet');
    }
  };
  try {
    assertUnchanged(getArchive());
  } finally {
    Layout.moveDirectory = moveDirectory;
  }
};

var testNoResidue = function() {
  var oldImage = target.layout.images.get(0);
  var oldId = oldImage._id;
  var oldName = String(oldImage.fileName);
  assertNull(importInto(target, getArchive()));
  assertNull(importInto(target, getArchive()));
  var rows = queryImages(target);
  assertTrue(rows.length > 0);
  rows.forEach(function(row) {
    assertEqual(row.indexOf(oldId + ':'), -1);
    assertEqual(row.split(':')[1], 'imported');
  });
  var sql = new Sql;
  var count = 0;
  sql.retrieve("select id from metadata where parent_type = 'Image' and parent_id = $0", oldId);
  sql.traverse(function() {
    count += 1;
  });
  assertEqual(count, 0);
  listFiles(target).forEach(function(path) {
    assertEqual(path.indexOf(oldName), -1);
    assertEqual(path.indexOf('/layout-new-'), -1);
    assertEqual(path.indexOf('/layout-old-'), -1);
  });
};

var testLeftoversAreRemoved = function() {
  var add = function(name, age) {
    var dir = new java.io.File(target.getStaticFile(name).toString());
    dir.mkdirs();
    dir.setLastModified(Date.now() - age);
    return dir;
  };
  var old = add('layout-old-test', 2 * Date.ONEDAY);
  var recent = add('layout-new-test', 0);
  assertNull(importInto(target, getArchive()));
  assertFalse(old.exists());
  assertTrue(recent.exists());
};

// The directory of the old layout has to look recent, even if the layout was not changed for a long time
var testOldLayoutIsNotALeftover = function() {
  var moveDirectory = Layout.moveDirectory;
  var ages = [];
  new java.io.File(target.layout.getFile().toString()).setLastModified(Date.now() - 2 * Date.ONEDAY);
  Layout.moveDirectory = function(source, directory) {
    moveDirectory(source, directory);
    if (String(directory.getName()).startsWith('layout-old-')) {
      ages.push(Date.now() - directory.lastModified());
      // Another import at the same time does not remove it
      target.layout.removeLeftovers();
      new java.io.File(target.getStaticFile('layout').toString()).mkdirs();
      target.layout.removeLeftovers();
      new java.io.File(target.getStaticFile('layout').toString())['delete']();
      assertTrue(directory.exists());
    }
  };
  try {
    assertNull(importInto(target, getArchive()));
  } finally {
    Layout.moveDirectory = moveDirectory;
  }
  assertEqual(ages.length, 1);
  assertTrue(ages[0] < Date.ONEDAY);
};

var testTemporaryFilesAreRemoved = function() {
  var count = function() {
    return new java.io.File(java.lang.System.getProperty('java.io.tmpdir')).list().filter(function(name) {
      return String(name).startsWith('antville-layout-import-');
    }).length;
  };
  var before = count();
  assertNull(importInto(target, getArchive()));
  assertNotNull(importInto(target, changeData(/<version[^>]*>[^<]*<\/version>/, '')));
  assertEqual(count(), before);
};
