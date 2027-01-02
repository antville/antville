// The Antville Project
// http://code.google.com/p/antville
//
// Copyright 2001–2014 by the Workers of Antville.
//
// Licensed under the Apache License, Version 2.0 (the ``License'');
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//   http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an ``AS IS'' BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

/**
 * @fileOverview Defines the Layout prototype
 */

markgettext('Layout');
markgettext('layout');
markgettext('a layout');

/** @constant */
Layout.VALUES = [
  'background color',
  'link color',
  'active link color',
  'visited link color',
  'big font',
  'big font size',
  'big font color',
  'base font',
  'base font size',
  'base font color',
  'small font',
  'small font size',
  'small font color'
];

/**
 * @param {Site} site
 * @param {User} user
 * @returns {Layout}
 */
Layout.add = function(site, user) {
  HopObject.confirmConstructor(Layout);
  var layout = new Layout;
  layout.site = site;
  layout.creator = user || session.user;
  layout.created = new Date;
  layout.mode = Layout.DEFAULT;
  layout.reset();
  layout.touch();
  site.layout = layout;
  return layout
}

/**
 *
 * @param {Object} [options]
 */
Layout.remove = function(options) {
  if (!options) options = {};
  if (this.constructor === Layout) {
    // The “force” flag is set e.g. when a whole site is removed
    if (!options.force) {
      this.saveBackup();
    }
    HopObject.remove.call(this.skins);
    HopObject.remove.call(this.images);
    this.getFile().removeDirectory();
    if (options.force) {
      this.deleteMetadata();
      this.remove();
    }
  }
  return;
};

/**
 * @function
 * @param {Boolean} [value]
 * @returns {Boolean}
 */
Layout.sandbox = function(value) {
  var cookie = User.COOKIE + 'LayoutSandbox';
  if (typeof value === 'undefined') {
    return req.cookies[cookie] === 'true';
  }
  if (value === true) {
    res.setCookie(cookie, true);
  } else if (value === false) {
    res.unsetCookie(cookie);
  }
  return value;
}

/**
 * @function
 * @returns {String[]}
 * @see defineConstants
 */
Layout.getModes = defineConstants(Layout, 'default', 'shared');

this.handleMetadata('origin');
this.handleMetadata('originator');
this.handleMetadata('originated');

/**
 * @name Layout
 * @constructor
 * @property {Date} created
 * @property {User} creator
 * @property {Images} images
 * @property {Metadata} metadata
 * @property {String} mode
 * @property {Date} modified
 * @property {User} modifier
 * @property {String} origin
 * @property {String} originator
 * @property {Date} originated
 * @property {Site} site
 * @property {Skins} skins
 * @extends HopObject
 */
Layout.prototype.constructor = function() {
  HopObject.confirmConstructor.call(this);
  return this;
}

/**
 *
 * @param {String} action
 * @returns {Boolean}
 */
Layout.prototype.getPermission = function(action) {
  switch (action) {
    case '.':
    case 'main':
    case 'export':
    case 'images':
    case 'import':
    case 'reset':
    case 'skins':
    case 'sandbox':
    return res.handlers.site.getPermission('main') &&
        Membership.require(Membership.OWNER) ||
        User.require(User.PRIVILEGED);
  }
  return false;
}

// FIXME: The Layout.href method is overwritten to guarantee that
// URLs won't contain the layout ID instead of 'layout'
/**
 *
 * @param {String} action
 * @returns {String}
 */
Layout.prototype.href = function(action) {
  res.push();
  res.write(res.handlers.site.href());
  res.write('layout/');
  action && res.write(action);
  return res.pop();
}

Layout.prototype.main_action = function() {
  if (req.postParams.save) {
    try {
      this.update(req.postParams);
      res.message = gettext('Successfully updated the layout.');
      res.redirect(this.href());
    } catch (ex) {
      res.message = ex;
      app.log(ex);
    }
  }
  res.data.title = gettext('Layout');
  res.data.body = this.renderSkinAsString('$Layout#main');
  res.handlers.site.renderSkin('Site#page');
  return;
}

/**
 *
 * @param {String} name
 * @returns {Object}
 */
Layout.prototype.getFormOptions = function(name) {
  switch (name) {
    case 'mode':
    return Layout.getModes();
    case 'parent':
    return this.getParentOptions();
  }
}

/**
 *
 * @param {Object} data
 */
Layout.prototype.update = function(data) {
  var skin = this.skins.getSkin('Site', 'values');
  if (!skin) {
    Skin.add('Site', 'values', this);
  }
  res.push();
  for (var key in data) {
    var prefix = 'av-value ';
    if (key.startsWith(prefix)) {
      var value = data[key];
      key = key.substr(prefix.length);
      res.write('<% value ');
      res.write(quote(key, '\\s'));
      res.write(String.SPACE);
      res.write(quote(value, '\\s'));
      res.write(' %>\n');
    }
  }
  res.write('\n');
  skin.setSource(res.pop());
  Layout.sandbox(!!data.sandbox);
  this.description = data.description;
  this.mode = data.mode;
  this.touch();
  return;
}

Layout.prototype.reset_action = function() {
  if (req.data.proceed) {
    try {
      Layout.remove.call(this);
      this.reset();
      res.message = gettext('{0} was successfully reset.', gettext('Layout'));
      res.redirect(this.href());
    } catch(ex) {
      res.message = ex;
      app.log(ex);
    }
  }

  session.data.location = this.href();
  res.data.action = this.href(req.action);
  res.data.title = gettext('Confirm Reset');
  res.data.body = this.renderSkinAsString('$HopObject#confirm', {
    text: this.getConfirmText()
  });
  res.handlers.site.renderSkin('Site#page');
}

/**
 * Saves an archive of the layout in the temporary directory if possible.
 */
Layout.prototype.saveBackup = function() {
  var dir = this.getFile();
  if (dir.exists() && dir.list().length > 0) {
    var zip = this.getArchive(res.skinpath);
    var file = java.io.File.createTempFile(this.site.name + '-layout-', '.zip');
    zip.save(file);
  }
};

Layout.prototype.export_action = function() {
  res.contentType = 'application/zip';
  var zip = this.getArchive(res.skinpath);
  res.setHeader('Content-Disposition',
      'attachment; filename=' + this.site.name + '-layout.zip');
  res.writeBinary(zip.getData());
  return;
}

/**
 * Matches the files of a layout archive, see Layout#getArchive: the data file,
 * images on the top level, and skins in one directory per prototype.
 * @constant
 */
Layout.ARCHIVE_PATTERN =
  /^(?:data\.xml|[^.\/\\][^\/\\]*\.(?:gif|jpe?g|png|webp)|[^.\/\\][^\/\\]*\/[^.\/\\][^\/\\]*\.skin)$/i;

/**
 * Checks a file name from an uploaded layout archive. It must not contain a path.
 * @param {String} name
 * @returns {Boolean}
 */
Layout.isFileName = function (name) {
  return /^[^.\/\\][^\/\\]*$/.test(name);
};

/**
 * Reads a layout archive and checks it completely, without changing any layout.
 * @param {java.io.File} file
 * @returns {Object} The archive, the names of its usable files, and the content of its data file
 * @throws {Error} If the archive cannot be imported
 */
Layout.readArchive = function(file) {
  var error = Error(gettext('Sorry, this layout is not compatible with Antville.'));
  var zip = new helma.Zip(file);
  // Ignore any file which does not belong to a layout
  var names = zip
    .list()
    .toc.map((entry) => String(entry.name))
    .filter((name) => Layout.ARCHIVE_PATTERN.test(name));
  if (!names.includes('data.xml')) {
    throw error;
  }
  var dir = new helma.File(
    java.nio.file.Files.createTempDirectory('antville-layout-import-').toString()
  );
  try {
    // Extracting all of the files detects damaged ones, too
    for (let name of names) {
      zip.extract(name, dir);
    }
    var data = Xml.read(new helma.File(dir, 'data.xml'));
    if (!data || !data.version) {
      throw error;
    }
    data.images && data.images.forEach(function() {
      if (!this.fileName || !names.includes(String(this.fileName))) {
        throw error;
      }
      for (let name of [this.fileName, this.thumbnailName]) {
        if (name && !Layout.isFileName(name)) {
          throw error;
        }
      }
    });
  } finally {
    dir.removeDirectory();
  }
  return {zip: zip, names: names, data: data};
};

/**
 * Replaces the layout with the one from an archive. The new layout is completely prepared in a directory of
 * its own first. Helma keeps all changes of the database in memory until `res.commit()`, so the current
 * layout is not touched before both can be switched.
 * @param {java.io.File} file
 * @throws {Error} If the archive could not be imported; the current layout is unchanged then
 */
Layout.prototype.importArchive = function(file) {
  var archive = Layout.readArchive(file);
  this.saveBackup();
  this.removeLeftovers();

  var site = this.site;
  var getDirectory = function(name) {
    return new java.io.File(site.getStaticFile(name).toString());
  };
  var id = java.util.UUID.randomUUID();
  var currentDir = getDirectory('layout');
  var newDir = getDirectory('layout-new-' + id);
  var oldDir = getDirectory('layout-old-' + id);
  var skinPath = res.skinpath;
  var isComplete = false;

  // Store earlier changes of this request, they should not get lost if the import fails
  res.commit();

  try {
    res.meta.preparedLayout = {id: this._id, directory: newDir.getName()};
    res.skinpath = this.getSkinPath();
    this.replaceContent(archive);
    delete res.meta.preparedLayout;

    if (currentDir.exists()) {
      // Moving keeps the modification time, but Layout#removeLeftovers needs the time of the import
      currentDir.setLastModified(Date.now());
      Layout.moveDirectory(currentDir, oldDir);
    }
    Layout.moveDirectory(newDir, currentDir);
    res.commit();
    isComplete = true;
  } finally {
    delete res.meta.preparedLayout;
    res.skinpath = skinPath;
    if (!isComplete) {
      res.rollback();
      if (!newDir.exists() && currentDir.exists()) {
        Layout.moveDirectory(currentDir, newDir);
      }
      oldDir.exists() && Layout.moveDirectory(oldDir, currentDir);
    }
    new helma.File(newDir.toString()).removeDirectory();
    isComplete && new helma.File(oldDir.toString()).removeDirectory();
  }
};

/**
 * @param {java.io.File} source
 * @param {java.io.File} target
 * @throws {Error} If the directory could not be moved
 */
Layout.moveDirectory = function(source, target) {
  java.nio.file.Files.move(source.toPath(), target.toPath());
};

/**
 * Removes the directories which an aborted import left behind, e.g. because of a crash. Recent ones are kept,
 * as they could belong to an import still running.
 */
Layout.prototype.removeLeftovers = function() {
  if (!this.getFile().exists()) {
    return;
  }
  var limit = Date.now() - Date.ONEDAY;
  var dirs = new java.io.File(this.site.getStaticFile().toString()).listFiles() || [];
  for (let dir of dirs) {
    if (/^layout-(?:new|old)-/.test(dir.getName()) && dir.lastModified() < limit) {
      new helma.File(dir.toString()).removeDirectory();
    }
  }
};

/**
 * Replaces the skins, images and files of the layout with those of an archive. This is only meant for a
 * prepared layout, because it removes everything first.
 * @param {Object} archive
 * @see Layout.readArchive
 * @see Layout#importArchive
 */
Layout.prototype.replaceContent = function(archive) {
  var layout = this;
  var layoutDir = this.getFile();
  var data = archive.data;
  HopObject.remove.call(this.skins);
  HopObject.remove.call(this.images);
  // Removing skins can create files
  layoutDir.removeDirectory();
  for (let name of archive.names) {
    archive.zip.extract(name, layoutDir);
  }
  this.origin = data.origin;
  this.originator = data.originator;
  this.originated = data.originated;
  data.images && data.images.forEach(function() {
    var content = new helma.File(layoutDir, this.fileName);
    this.file_origin = data.origin;
    this.file = Packages.helma.util.MimePart(this.name, content.toByteArray(), this.contentType);
    Image.add(this, layout);
  });
  this.touch();
};

Layout.prototype.import_action = function() {
  var data = req.postParams;
  if (data.submit) {
    var zipFile;
    try {
      if (!data.upload || data.upload.contentLength === 0) {
        throw Error(gettext('Please upload a zipped layout archive'));
      }
      // Store the upload outside of the public static directory
      zipFile = java.io.File.createTempFile('antville-layout-import-', '.zip');
      data.upload.writeToFile(zipFile.getParent(), zipFile.getName());
      this.importArchive(zipFile);
      res.message = gettext('The layout was successfully imported.');
    } catch (ex) {
      res.message = ex;
      app.log(ex);
    } finally {
      zipFile && zipFile['delete']();
    }
    res.redirect(this.href(req.action));
  }
  res.data.title = gettext('Import Layout');
  res.data.body = this.renderSkinAsString('$Layout#import');
  res.handlers.site.renderSkin('Site#page');
  return;
}

/**
 *
 * @param {String} name
 * @param {String} fallback
 * @returns {Image}
 */
Layout.prototype.getImage = function(name, fallback) {
  var layout = this;
  while (layout) {
    layout.images.prefetchChildren();
    if (layout.images.get(name)) {
      return layout.images.get(name);
    }
    if (fallback && layout.images.get(fallback)) {
      return layout.images.get(fallback);
    }
    layout = layout.parent;
  }
  return null;
}

/**
 *
 * @param {String} name
 * @returns {helma.File}
 */
Layout.prototype.getFile = function(name) {
  name || (name = String.EMPTY);
  // See Layout#importArchive
  var prepared = res.meta.preparedLayout;
  var directory = prepared && prepared.id === this._id ? prepared.directory : 'layout';
  return this.site.getStaticFile(directory + '/' + name);
}

/**
 * @returns {String[]}
 */
Layout.prototype.getSkinPath = function() {
  if (!this.site) {
    return null;
  }
  var skinPath = [this.getFile().toString()];
  return skinPath;
}

/**
 *
 */
Layout.prototype.reset = function() {
  var skinFiles = app.getSkinfilesInPath([app.dir]);
  var content, dir, file;
  for (var name in skinFiles) {
    if (content = skinFiles[name][name]) {
      dir = this.getFile(name);
      file = new helma.File(dir, name + '.skin');
      dir.makeDirectory();
      file.open();
      file.write(content);
      file.close();
    }
  }

  // FIXME: Reset the Site skin of root separately
  content = skinFiles.Root.Site;
  file = new helma.File(this.getFile('Root'), 'Site.skin');
  dir.makeDirectory();
  file.open();
  file.write(content);
  file.close()

  this.touch();
  return;
}

/**
 *
 * @param {String} skinPath
 * @returns {helma.Zip}
 */
Layout.prototype.getArchive = function(skinPath) {
  var zip = new helma.Zip();
  var skinFiles = app.getSkinfilesInPath(skinPath);
  for (var name in skinFiles) {
    if (skinFiles[name][name]) {
      var file = new helma.File(this.getFile(name), name + '.skin');
      if (file.exists()) {
        zip.add(file, name);
      }
    }
  }

  // FIXME: Add the Site skin of root separately
  file = new helma.File(this.getFile('Root'), 'Site.skin');
  file.exists() && zip.add(file, 'Root');

  var data = new HopObject;
  data.images = new HopObject;
  this.images.forEach(function() {
    this.getStoredFiles().forEach(function(file, index) {
      try {
        zip.add(file);
      } catch (ex) {
        // An archive without the image itself is not usable, but the thumbnail can be missing
        if (index === 0) {
          throw ex;
        }
      }
    });
    var image = new HopObject;
    for (let key of Image.KEYS) {
      // The import rejects archives with such a name and creates a new thumbnail anyway
      if (key === 'thumbnailName' && this[key] && !Image.isValidFileName(this[key])) {
        continue;
      }
      image[key] = this[key];
      data.images.add(image);
    }
  });

  data.version = Root.VERSION.toString();
  data.origin = this.origin || this.site.href();
  data.originator = this.originator || session.user.name;
  data.originated = this.originated || new Date;

  // FIXME: XML encoder is losing all mixed-case properties :(
  var xml = new java.lang.String(Xml.writeToString(data));
  zip.addData(xml.getBytes('UTF-8'), 'data.xml');
  zip.close();
  return zip;
}


/**
 * @returns {String}
 */
Layout.prototype.getConfirmText = function() {
  return gettext('You are about to reset the layout of site {0}.',
      this.site.name);
}
/**
 *
 * @param {String} name
 * @returns {HopObject}
 */
Layout.prototype.getMacroHandler = function(name) {
  switch (name) {
    case 'skins':
    return this[name];

    default:
    return null;
  }
}

/**
 *
 * @param {Object} param
 * @param {String} name
 * @param {String} mode
 */
Layout.prototype.image_macro = function(param, name, mode) {
  name || (name = param.name);
  if (!name) {
    return;
  }

  var image = this.getImage(name, param.fallback);
  if (!image) {
    return;
  }

  var action = param.linkto;
  delete(param.name);
  delete(param.linkto);

  switch (mode) {
    case 'url' :
    return res.write(image.getUrl());
    case 'thumbnail' :
    action || (action = image.getUrl());
    return image.thumbnail_macro(param);
  }
  image.render_macro(param);
  return;
}

/**
 *
 */
Layout.prototype.values_macro = function() {
  var values = [];
  for (var key in res.meta.values) {
    values.push({
      key: key,
      value: res.meta.values[key]
    });
  }

  this.renderSkin('$Layout#value', {'class': 'uk-hidden'});

  values.sort(new String.Sorter('key'));
  for (let pair of values) {
    var type = getType(pair.key);
    this.renderSkin('$Layout#value', {
      title: pair.key.capitalize(),
      name: 'av-value ' + pair.key,
      value: getValue(pair.value, type),
      type: type,
      macro: '<% value ' + quote(pair.key, '\\s') + ' %>'
    });
  }

  function getValue(value, type) {
    return {
      color: getColor(value)
    }[type] || value;
  }

  function getType(name) {
    var parts = name.split(String.SPACE);
    var typePart = parts.pop();
    var types = {
      color: 'color'
    };
    return types[typePart] || 'text';
  }

  function getColor(value) {
    value = String(value).trim();
    if (value.startsWith('#') && value.length === 4) {
      var color = ['#'];
      for (var i = 1, char; i < value.length; i += 1) {
        char = value[i];
        color.push(char, char);
      }
      return color.join(String.EMPTY);
    }
    return value;
  }
  return;
}

/**
 *
 */
Layout.prototype.sandbox_macro = function() {
  res.write(Layout.sandbox());
  return;
}

