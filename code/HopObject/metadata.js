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
 * @fileOverview Defines metadata extensions of Helma’s built-in
 * HopObject prototype.
 */

/**
 * Defines a getter, a setter and a macro for a metadata field.
 * @param {String} name
 * @param {Function} [mayRead] Called on the object: the macro and the form macros only write
 * the value if it returns true, because skins can render foreign objects.
 * @see HopObject#mayReadMetadata
 */
HopObject.prototype.handleMetadata = function(name, mayRead) {
  this.__defineGetter__(name, function() {
    return this.getMetadata(name);
  });

  this.__defineSetter__(name, function(value) {
    return this.setMetadata(name, value);
  });

  if (mayRead) {
    if (!Object.prototype.hasOwnProperty.call(this, 'metadataReadChecks')) {
      this.metadataReadChecks = {};
    }
    this.metadataReadChecks[name] = mayRead;
  }

  this[name + '_macro'] = function(param) {
    if (!this.mayReadMetadata(name)) {
      return null;
    }
    return this[name] || null;
  };
};

/**
 * Checks if the current user may read a metadata field, as defined with handleMetadata().
 * @param {String} name
 * @returns {Boolean}
 */
HopObject.prototype.mayReadMetadata = function(name) {
  var mayRead = this.metadataReadChecks && this.metadataReadChecks[name];
  return !mayRead || Boolean(mayRead.call(this));
};

/**
 *
 * @param {String} name
 * @returns {Object}
 */
HopObject.prototype.getMetadata = function(name) {
  if (!this.metadata) {
    app.log('No metadata collection defined for prototype ' + this.constructor.name);
    return name ? null : {};
  }

  var self = this;
  this.metadata.prefetchChildren();

  if (!name) {
    var result = {};
    this.metadata.forEach(function() {
      var name = this.name;
      if (name) {
        result[name] = self.getMetadata(name);
      }
    });
    return result;
  }

  var meta = this.metadata.get(name);
  if (!meta) {
    return null;
  }

  return meta.getValue();
}

/**
 *
 * @param {String} name
 * @param {Object} value
 */
HopObject.prototype.setMetadata = function(name, value) {
  if (!this.metadata) {
    throw Error('No metadata collection defined for prototype ' + this.constructor.name);
  }

  if (!name) {
    throw Error('Insufficient arguments');
  }

  if (typeof name === 'object') {
    for (var i in name) {
      this.setMetadata(i, name[i]);
    }
    return;
  }

  var metadata = this.metadata.get(name);

  if (metadata) {
    metadata.setValue(value);
  } else {
    metadata = new Metadata(this, name, value);
    if (metadata.value !== null) {
      // metadata.persist() is not enough or there will be redundant records!
      this.metadata.add(metadata);
    }
  }
  return;
}

/**
 *
 * @param {String} name
 */
HopObject.prototype.deleteMetadata = function(name) {
  if (!this.metadata) {
    throw Error('No metadata collection defined for prototype ' + this.constructor.name);
  }

  var self = this;

  if (arguments.length === 0) {
    HopObject.remove.call(this.metadata);
    return;
  }

  Array.prototype.forEach.call(arguments, function(name) {
    var metadata = self.metadata.get(name);
    metadata && metadata.remove();
    return;
  });
  return;
}

/**
 *
 * @param {Object} param
 * @param {String} name
 */
HopObject.prototype.metadata_macro = function(param, name) {
  if (!mayDebugProperty(name)) {
    console.warn('metadata: “' + name + '” is only available for debugging by administrators');
    return;
  }
  var value = this.getMetadata(name);
  value && res.write(value);
  return;
}
