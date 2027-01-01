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
 * @fileOverview Defines the Image prototype.
 */

app.addRepository("modules/helma/Http.js");

markgettext('Image');
markgettext('image');

this.handleMetadata('contentLength');
this.handleMetadata('contentType');
this.handleMetadata('description');
this.handleMetadata('fileName');
this.handleMetadata('height');
this.handleMetadata('thumbnailHeight');
this.handleMetadata('thumbnailName');
this.handleMetadata('thumbnailWidth');
this.handleMetadata('origin');
this.handleMetadata('width');

/** @constant */
Image.THUMBNAILWIDTH = 100;
/**
 * The text of a placeholder is reduced to a single line if there is less space.
 * @constant
 */
Image.MINPLACEHOLDERHEIGHT = 50;

/** @constant */
Image.KEYS = ['name', 'created', 'modified', 'origin', 'description',
    'contentType', 'contentLength', 'width', 'height', 'thumbnailName',
    'thumbnailWidth', 'thumbnailHeight', 'fileName', 'site'];

/**
 * @param {Object} data
 * @param {Site|Layout} parent
 * @param {User} user
 * @returns {Image}
 */
Image.add = function(data, parent, user) {
  HopObject.confirmConstructor(Image);
  parent || (parent = res.handlers.site);
  user || (user = session.user);
  var placeholder = HopObject.getPlaceholder(data, parent.images, user);
  if (placeholder) {
    return placeholder.replacePlaceholder(data, user);
  }
  var image = new Image;
  if (data) {
    // The metadata (e.g. description) is set by `update()` after the image is persistent
    for (let key of ['name', 'created', 'modified', 'site']) {
      image[key] = data[key];
    }
  }
  image.parent = parent;
  // Only set by Helma when the image becomes persistent, but `getFile()` needs it to find the right directory before
  image.parent_type = parent._prototype;
  image.created = image.modified = new Date;
  image.creator = image.modifier = user;
  image.update(data);
  parent.images.add(image);
  return image;
}

/**
 * Removes the files and the data of an image. It stays as a placeholder because it could be embedded
 * anywhere; deleting the placeholder removes it completely. Images of layouts are always removed.
 * @param {Object} [options] The submitted form data
 * @param {String} [role] The role of the user deleting the image
 * @returns {String}
 * @see HopObject#leavePlaceholder
 */
Image.remove = function(options, role) {
  if (this.constructor !== Image) {
    return;
  }
  if (!this.isDeleted()) {
    this.removeFiles();
    if (this.parent_type !== 'Layout') {
      // The placeholder is as large as the image, so the layout of a page stays the same
      var size = {width: this.width, height: this.height};
      if (this.thumbnailName) {
        size.thumbnailWidth = this.thumbnailWidth;
        size.thumbnailHeight = this.thumbnailHeight;
      }
      this.leavePlaceholder(role);
      this.setMetadata(size);
      return this.parent.images.href();
    }
  }
  this.setTags(null);
  this.deleteMetadata();
  this.remove();
  return;
}

/**
 *
 * @param {String} type
 * @returns {String}
 */
Image.getFileExtension = function(type) {
  type = String(type);
  // Sometimes type is like 'image/jpeg;charset=ISO-8859-1'
  var index = type.lastIndexOf(';');
  if (index > -1) {
    type = type.substr(0, index);
  }
  switch (type.toLowerCase()) {
    case 'image/gif':
    return '.gif';
    case 'image/jpg':
    case 'image/jpeg':
    case 'image/pjpeg':
    return '.jpg';
    case 'image/png':
    case 'image/x-png':
    return '.png';
    case 'image/webp':
    return '.webp';
  }
  return null;
}

/**
 * @name Image
 * @constructor
 * @param {Object} data
 * @property {Number} contentLength
 * @property {String} contentType
 * @property {Date} created
 * @property {User} creator
 * @property {String} description
 * @property {String} fileName
 * @property {Number} height
 * @property {Metadata} metadata
 * @property {Date} modified
 * @property {User} modifier
 * @property {String} name
 * @property {} origin
 * @property {HopObject} parent
 * @property {Number} parent_id
 * @property {String} parent_type
 * @property {String} prototype
 * @property {Tag[]} tags
 * @property {Number} thumbnailHeight
 * @property {String} thumbnailName
 * @property {Number} thumbnailWidth
 * @property {Number} width
 * @extends HopObject
 */
Image.prototype.constructor = function(data) {
  HopObject.confirmConstructor.call(this);
  return this;
}

/**
 *
 * @param {String} action
 * @return {Boolean}
 */
Image.prototype.getPermission = function(action) {
  var defaultGrant = this._parent.getPermission('main');
  if (this.isDeleted()) {
    switch (action) {
      case '.':
      case 'main':
      return true;

      case 'delete':
      return this.mayRemovePlaceholder();
    }
    return false;
  }
  switch (action) {
    case '.':
    case 'main':
    return true;
    case 'delete':
    return defaultGrant && this.creator === session.user ||
        Membership.require(Membership.MANAGER) ||
        User.require(User.PRIVILEGED);
    case 'edit':
    return defaultGrant && this.creator === session.user ||
        Membership.require(Membership.MANAGER) ||
        User.require(User.PRIVILEGED) &&
        this.parent_type !== 'Layout' ||
        this.parent === path.layout;
  }
  return false;
}

/**
 *
 * @param {String} action
 * @returns {String}
 */
Image.prototype.href = function(action) {
  if (action !== 'replace') {
    if (this.parent_type === 'Layout' && this.parent !== path.layout) {
      return this.getUrl();
    }
  } else {
    return res.handlers.images.href('create') + '?name=' + this.name;
  }
  return HopObject.prototype.href.apply(this, arguments);
}

Image.prototype.main_action = function() {
  if (this.isDeleted()) {
    res.status = 410; // Gone
    res.handlers.site.renderPage({
      title: this.getPlaceholderText(),
      body: this.renderSkinAsString('$Image#deleted')
    });
    return;
  }
  res.handlers.site.renderPage({
    type: 'article',
    schema: 'http://schema.org/ImageObject',
    title: gettext('Image: {0}', this.getTitle()),
    body: this.renderSkinAsString('Image#main'),
    images: [this.getUrl()]
  });
  return;
}

Image.prototype.edit_action = function() {
  File.redirectOnUploadError(this.href(req.action));

  if (req.postParams.save) {
    try {
      File.redirectOnExceededQuota(this.href(req.action));
      this.update(req.postParams);
      res.message = gettext('The changes were saved successfully.');
      res.redirect(this.href());
    } catch (ex) {
      res.message = ex;
      app.log(ex);
    }
  }

  res.data.action = this.href(req.action);
  res.data.title = gettext('Edit Image');
  res.data.body = this.renderSkinAsString('$Image#edit');
  res.handlers.site.renderSkin('Site#page');
  return;
}

/**
 * Images belong to a site or to the layout of a site.
 * @returns {Site}
 */
Image.prototype.getSite = function() {
  var parent = this.parent;
  if (parent instanceof Layout) {
    return parent.site;
  }
  return parent instanceof Site ? parent : null;
}

/**
 *
 * @param {String} name
 * @returns {Object}
 */
Image.prototype.getFormValue = function(name) {
  if (!this.mayReadFormValues(name)) {
    return HopObject.prototype.getFormValue.call(this, name);
  }

  var self = this;

  var getOrigin = function(str) {
    var origin = req.postParams.file_origin || self.origin;
    if (origin && origin.contains('://')) {
      return origin;
    }
    return null;
  }

  if (req.isPost()) {
    if (name === 'file') {
      return getOrigin();
    }
    return req.postParams[name];
  }
  switch (name) {
    case 'file':
    return getOrigin();
    case 'tags':
    return this.getTags();
  }
  return this[name] || req.queryParams[name];
}

/**
 *
 * @param {Object} data
 */
Image.prototype.update = function(data) {
  if (data.uploadError) {
    app.log(data.uploadError);
    throw Error(gettext('File size is exceeding the upload limit.'));
  }

  var mime = data.file;
  var origin = data.file_origin;
  var isLayout = (this.parent_type === 'Layout' || path && !!path.layout);
  var isNew = this.isTransient();

  if (!mime || mime.contentLength < 1) {
    if (origin && origin !== this.origin) {

      mime = fetchRemoteFile(origin, 'image/*');

      if (!mime) {
        throw Error(gettext('Could not fetch the file from the given URL.'));
      }
    }
    // A placeholder needs a new image, too
    if ((!mime || mime.contentLength < 1) && (this.isTransient() || this.isDeleted())) {
      throw Error(gettext('There was nothing to upload. Please be sure to choose a file.'));
    }
  }

  if (mime.contentLength > 0) {
    var extension = Image.getFileExtension(mime.contentType);
    if (!extension) {
      throw Error(gettext('This does not seem to be a valid JPG, PNG or GIF image.'));
    }

    var mimeName = mime.normalizeFilename(mime.name);

    if (this.isTransient()) {
       var name = data.name || mimeName.replace(/\.[^.]+$/, '');
       this.name = this.parent.images.getAccessName(name);
    }

    // Helma saves the changes made so far even if the update fails, so nothing of the image is changed
    // before its new files are written: everything is kept in local variables until then
    var thumbnail;
    var image = this.getHelmaImage(mime, isLayout ? null :
        res.handlers.site.imageDimensionLimits);

    // Create a thumbnail version if the image size exceeds constraints
    if (image.width > Image.THUMBNAILWIDTH) {
      thumbnail = this.getHelmaImage(mime, [Image.THUMBNAILWIDTH]);
    }

    // The names are new every time, so the new files never overwrite the old ones
    var fileName = File.getName(this.name) + extension;
    var thumbnailName = thumbnail ? fileName.replace(/(\.[^.]+$)/, '-small$1') : null;
    var contentLength;

    try {
      this.writeFiles(image.data || mime, thumbnail && thumbnail.data, fileName, thumbnailName);
      contentLength = this.getFile(fileName).getLength();
    } catch (ex) {
      // Do not leave the new files behind, nothing refers to them
      try {
        this.getFile(fileName).remove();
        thumbnailName && this.getFile(thumbnailName).remove();
      } catch (cleanupEx) {
        app.log(cleanupEx);
      }
      throw ex;
    }

    // The files which are replaced by the new ones
    var staleFiles = isNew ? [] : this.getStoredFiles();

    // A new image is made persistent only now, after its files are written. Its metadata is set afterwards and
    // only once: metadata set on the transient image would be stored a second time, and could not be read back
    // in this request (e.g. for the URL returned by the API). See also Helma bug #607
    if (isNew) {
      this.persist();
    }

    this.contentType = mime.contentType;
    File.prototype.setOrigin.call(this, origin);
    this.width = image.width;
    this.height = image.height;
    this.fileName = fileName;
    this.contentLength = contentLength;

    if (thumbnail) {
      this.thumbnailName = thumbnailName;
      this.thumbnailWidth = thumbnail.width;
      this.thumbnailHeight = thumbnail.height;
    } else if (!isNew) {
      // NOTE: delete operator won't work here due to getter/setter methods
      this.deleteMetadata('thumbnailName', 'thumbnailWidth', 'thumbnailHeight');
    }

    staleFiles.forEach(function(file) {
      try {
        file.remove();
      } catch (ex) {
        app.log(ex);
      }
    });
  }

  // Layout images cannot be tagged
  if (!isLayout) {
    this.setTags(data.tags || data.tag_array);
  }

  this.description = data.description;
  this.touch();
  return;
}

/**
 * @returns {String} The text displayed instead of a deleted image
 */
Image.prototype.getPlaceholderText = function() {
  switch (this.getDeletedBy()) {
    case HopObject.AUTHOR:
      return gettext('This image was removed by the author.');
    case HopObject.MODERATOR:
      return gettext('This image was removed by a moderator.');
    case HopObject.MANAGEMENT:
      return gettext('This image was removed by the management.');
    default:
      return gettext('This image was removed.');
  }
};

/**
 * The URL of an empty image, because only a valid image can replace another one if it was embedded by its URL.
 * The ID allows to add more information later.
 * @returns {String}
 * @see Image.renderPlaceholders
 */
Image.prototype.getPlaceholderUrl = function() {
  return Images.Default['pixel.gif'].getUrl() + '#image-' + this._id;
};

/**
 * Renders a box telling who has deleted the image. It has the same size as the image.
 * @param {Object} param
 * @param {String} [param.class]
 * @param {String} [param.width]
 * @param {String} [param.height]
 * @param {Number} [width] The original width
 * @param {Number} [height] The original height
 * @returns {String}
 */
Image.prototype.renderPlaceholder = function(param, width, height) {
  var getSize = function(value) {
    return /^\s*\d+(px)?\s*$/.test(value) ? parseInt(value, 10) : 0;
  };
  var text = encode(this.getPlaceholderText());
  var cls = ['av-image-placeholder'];
  var style = [];
  var ratio = width > 0 && height > 0 ? width / height : 0;
  var boxWidth = getSize(param.width);
  var boxHeight = getSize(param.height);
  var isFixed = boxHeight > 0;

  if (!boxWidth) {
    boxWidth = isFixed ? Math.round(boxHeight * ratio) : getSize(width);
  }
  if (!isFixed && ratio) {
    boxHeight = Math.round(boxWidth / ratio);
  }

  // Images shrink if there is not enough space, and keep their ratio unless the height is defined
  boxWidth && style.push('width: ' + boxWidth + 'px;');
  if (isFixed) {
    style.push('height: ' + boxHeight + 'px;');
  } else if (boxWidth && boxHeight) {
    style.push('aspect-ratio: ' + boxWidth + ' / ' + boxHeight + ';');
  }
  if (boxHeight > 0 && boxHeight < Image.MINPLACEHOLDERHEIGHT) {
    // There is only enough space for a single line
    cls.push('av-image-placeholder-small');
    style.push('line-height: ' + Math.max(boxHeight - 2, 1) + 'px;');
  }
  param['class'] && cls.push(param['class']);

  res.push();
  html.openTag('span', {'class': cls.join(String.SPACE), style: style.join(String.SPACE), title: text});
  res.write(text);
  html.closeTag('span');
  return res.pop();
};

/**
 * Finds the URLs of deleted images in HTML code written by users and tells who has deleted them:
 * images are replaced, links are removed, and everything with such a background image gets a title.
 * @param {String} str
 * @returns {String}
 * @see Image#getPlaceholderUrl
 */
Image.renderPlaceholders = function(str) {
  var marker = /\/pixel\.gif#image-(\d+)/;
  if (!marker.test(str)) {
    return str;
  }

  var doc = Packages.org.jsoup.Jsoup.parseBodyFragment(str);
  doc.outputSettings().prettyPrint(false);

  var process = function(name, callback) {
    var elements = doc.body().select('[' + name + '*=/pixel.gif#image-]');
    for (var i = 0; i < elements.size(); i += 1) {
      var element = elements.get(i);
      var match = marker.exec(String(element.attr(name)));
      var image = match && Image.getById(match[1]);
      image && image.isDeleted() && callback(element, image);
    }
  };

  process('style', function(element, image) {
    element.attr('title', image.getPlaceholderText());
  });

  process('href', function(element, image) {
    if (String(element.tagName()) === 'a') {
      ['href', 'target', 'rel', 'onclick'].forEach(function(name) {
        element.removeAttr(name);
      });
      element.tagName('span').attr('title', image.getPlaceholderText());
    }
  });

  process('src', function(element, image) {
    if (String(element.tagName()) === 'img') {
      element.before(image.renderPlaceholder({
        'class': encode(String(element.attr('class'))),
        width: String(element.attr('width')),
        height: String(element.attr('height'))
      }, image.width, image.height));

      // Macros do not support any of these, but authors can use them in HTML code. The last style wins
      var box = element.previousElementSibling();
      var style = [String(box.attr('style'))];
      var width = String(element.attr('width')).trim();
      var align = String(element.attr('align')).toLowerCase();
      if (/^\d+(\.\d+)?%$/.test(width)) {
        style.push('width: ' + width + ';');
      }
      if (align === 'left' || align === 'right') {
        style.push('float: ' + align + ';');
      }
      style.push(String(element.attr('style')));
      box.attr('style', style.join(String.SPACE).trim());
      element.remove();
    }
  });

  return String(doc.body().html());
};

/**
 *
 */
Image.prototype.creator_macro = function() {
  return this.isDeleted() ? null :
      HopObject.prototype.creator_macro.apply(this, arguments);
};

/**
 *
 */
Image.prototype.modifier_macro = function() {
  return this.isDeleted() ? null :
      HopObject.prototype.modifier_macro.apply(this, arguments);
};

Image.prototype.getMacroHandler = function (name) {
  switch (name) {
    case 'site':
    return this.parent;
  }
}

/**
 *
 */
Image.prototype.tags_macro = function() {
  // Tags are public, so this doesn’t go through getFormValue()
  return res.write(this.getTags());
}

/**
 *
 */
Image.prototype.contentLength_macro = function() {
  return res.write((this.contentLength / 1024).format('###,###') + ' KB');
}

/**
 *
 */
Image.prototype.url_macro = function() {
  return res.write(encodeURI(this.getUrl()));
}

/**
 *
 */
Image.prototype.macro_macro = function(param) {
  if (this.parent && this.parent.constructor === Layout) {
    param.suffix = null;
    return HopObject.prototype.macro_macro.call(this, param, 'layout.image');
  }
  return HopObject.prototype.macro_macro.call(this, param, 'image');
}

/**
 *
 * @param {Object} param
 */
Image.prototype.thumbnail_macro = function(param) {
  if (this instanceof HopObject && this.isDeleted()) {
    res.write(this.renderPlaceholder(param, this.thumbnailWidth || this.width, this.thumbnailHeight || this.height));
    return;
  }
  if (!this.thumbnailName) {
    return this.render_macro(param);
  }
  param.src = encodeURI(this.getUrl(this.getThumbnailFile().getName()));
  if (!param.title) { param.title = encode(this.description || ''); }
  param.alt = encode(param.alt || param.title);
  param.loading = "lazy";
  var width = param.width || this.thumbnailWidth;
  var height = param.height || this.thumbnailHeight;
  var style = [];
  width && style.push('width:', width + 'px;');
  height && style.push('height:', height + 'px;');
  param.border && style.push('border:', param.border + 'px;');
  param.style = style.join(String.SPACE);
  delete param.width;
  delete param.height;
  delete param.border;
  html.tag('img', param);
  return;
}

/**
 *
 * @param {Object} param
 */
Image.prototype.render_macro = function(param) {
  // Default images are using this method, too, but they are no HopObjects
  if (this instanceof HopObject && this.isDeleted()) {
    res.write(this.renderPlaceholder(param, this.width, this.height));
    return;
  }
  param.src = encodeURI(this.getUrl());
  if (!param.title) { param.title = encode(this.description || ''); }
  param.alt = encode(param.alt || param.title);
  param.loading = "lazy";
  var style = [];
  param.width && style.push('width:', param.width + 'px;');
  param.height && style.push('height:', param.height + 'px;');
  param.border && style.push('border:', param.border + 'px;');
  param.style = style.join(String.SPACE);
  delete param.width;
  delete param.height;
  delete param.border;
  html.tag('img', param);
  return;
};

Image.prototype.description_macro = function() {
  File.prototype.description_macro.apply(this, arguments);
};

/**
 *
 * @param {Object} name
 * @returns {helma.File}
 * @see Site#getStaticFile
 */
Image.prototype.getFile = function(name) {
  name || (name = this.fileName);
  if (this.parent_type === 'Layout') {
    var layout = this.parent || res.handlers.layout;
    return layout.getFile(name);
  }
  var site = this.parent || res.handlers.site;
  return site.getStaticFile('images/' + name);
}

/**
 *
 * @param {Object} name
 * @returns {String}
 * @see Site#getStaticUrl
 */
Image.prototype.getUrl = function(name) {
  if (this.isDeleted()) {
    return this.getPlaceholderUrl();
  }
  name || (name = this.fileName);
  if (this.parent_type === 'Layout') {
    var layout = this.parent || res.handlers.layout;
    var url = String.EMPTY;
    try {
      url = layout.site.getStaticUrl('layout/' + name);
    } catch (ex) {
      console.error(ex);
      console.error(this.toSource());
    }
    return url;
  }
  var site = this.parent || res.handlers.site;
  return site.getStaticUrl('images/' + name);
}

/**
 * @returns {helma.File}
 */
Image.prototype.getThumbnailFile = function() {
  return this.getFile(this.thumbnailName);
}

/**
 * @returns {String}
 */
Image.prototype.getJSON = function() {
  return {
    name: this.name,
    origin: this.origin,
    description: this.description,
    contentType: this.contentType,
    contentLength: this.contentLength,
    width: this.width,
    height: this.height,
    thumbnailName: this.thumbnailName,
    thumbnailWidth: this.thumbnailWidth,
    thumbnailHeight: this.thumbnailHeight,
    created: this.created,
    creator: this.creator ? this.creator.name : null,
    modified: this.modified,
    modifier: this.modifier ? this.modifier.name : null,
  }.toSource();
}

/**
 *
 * @param {helma.util.MimePart} mime
 * @param {Array} dimensionLimits [maxWidth, maxHeight]
 * @throws {Error}
 * @returns {Object}
 */
Image.prototype.getHelmaImage = function(mime, dimensionLimits) {
  if (!dimensionLimits) dimensionLimits = [];

  var maxWidth = dimensionLimits[0] || Infinity;
  var maxHeight = dimensionLimits[1] || Infinity;

  var result = {
    data: null,
    width: 0,
    height: 0
  };

  try {
    var image = new helma.Image(mime.inputStream);
    var factorH = 1, factorV = 1;

    if (maxWidth && image.width > maxWidth) {
      factorH = maxWidth / image.width;
    }

    if (maxHeight && image.height > maxHeight) {
      factorV = maxHeight / image.height;
    }

    if (factorH !== 1 || factorV !== 1) {
      var width = Math.ceil(image.width *
          (factorH < factorV ? factorH : factorV));
      var height = Math.ceil(image.height *
          (factorH < factorV ? factorH : factorV));

      image.resize(width, height);

      if (mime.contentType.endsWith('gif')) {
        image.reduceColors(256);
      }

      result.data = image;
    }

    result.width = image.width;
    result.height = image.height;
    return result;

  } catch (ex) {
    app.log(ex);
    throw Error(gettext('Could not resize the image.'));
  }
}

/**
 *
 * @param {helma.Image|helma.util.MimePart} data
 * @param {Object} thumbnail
 * @param {String} fileName
 * @param {String} thumbnailName
 * @throws {Error}
 */
Image.prototype.writeFiles = function(data, thumbnail, fileName, thumbnailName) {
  if (data) {
    try {
      // If data is a MimeObject (ie. has the writeToFile method)
      // the image was not resized and thus, we directly write it to disk
      var file = this.getFile(fileName);
      if (data.saveAs) {
        data.saveAs(file);
      } else if (data.writeToFile) {
        data.writeToFile(file.getParent(), file.getName());
      }
      if (thumbnail) {
        thumbnail.saveAs(this.getFile(thumbnailName));
      }
    } catch (ex) {
      app.log(ex);
      throw Error(gettext('Could not save the image file on disk.'));
    }
  }
  return;
}

/**
 * Checks that a stored file name does not lead out of the directory of the images.
 * @param {String} name
 * @returns {Boolean}
 */
Image.isValidFileName = function(name) {
  return !!name && String(name).split(/[\/\\]/).indexOf('..') < 0;
}

/**
 * Lists the image file and its thumbnail, e.g. for removing or exporting them. Names leading out of the
 * directory of the images are skipped: old images could be stored with a name from the request.
 * @returns {helma.File[]}
 */
Image.prototype.getStoredFiles = function() {
  var self = this;
  return [this.fileName, this.thumbnailName].filter(function(name) {
    var isValid = Image.isValidFileName(name);
    if (name && !isValid) {
      app.log('Skipped invalid file name of image #' + self._id + ': ' + name);
    }
    return isValid;
  }).map(function(name) {
    return self.getFile(name);
  });
}

/**
 * @throws {Error}
 */
Image.prototype.removeFiles = function() {
  try {
    this.getStoredFiles().forEach(function(file) {
      file.remove();
    });
  } catch (ex) {
    app.log(ex);
    throw Error(gettext('Could not remove the image file from disk.'));
  }
  return;
}

/**
 * @returns {String}
 */
Image.prototype.getConfirmText = function() {
  return gettext('You are about to delete the image {0}.', this.name);
}
