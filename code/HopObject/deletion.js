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
 * @fileOverview Defines the shared methods for deleting content.
 *
 * Content other objects depend on is not removed completely: it is emptied and
 * stays as a placeholder with the status “deleted”. The placeholder only knows
 * in which role somebody has deleted it, not who it was.
 */

/** @constant */
HopObject.DELETED = 'deleted';

/**
 * The person who created the content.
 * @constant
 */
HopObject.AUTHOR = 'author';

/**
 * An owner or manager of the site the content belongs to.
 * @constant
 */
HopObject.MODERATOR = 'moderator';

/**
 * A privileged user, or a job running without any user.
 * @constant
 */
HopObject.MANAGEMENT = 'management';

/**
 * Determines the role in which the current user deletes an object.
 * If more than one role applies, the most specific one is used.
 * @param {HopObject} item
 * @returns {String}
 */
HopObject.getDeletionRole = function(item) {
  if (session.user) {
    if (item.creator === session.user) {
      return HopObject.AUTHOR;
    }
    var site = item.getSite();
    if (site && Membership.require(Membership.MANAGER, site)) {
      return HopObject.MODERATOR;
    }
  }
  return HopObject.MANAGEMENT;
};

/**
 * @returns {Boolean}
 */
HopObject.prototype.isDeleted = function() {
  return this.status === HopObject.DELETED;
};

/**
 * Removes the content of an object and turns it into a placeholder.
 * Everything which is not stored as metadata or tag, e.g. files, needs to be removed by the caller.
 * This overwrites the status, so the caller needs to remember if the content was closed: otherwise,
 * everybody could see the placeholder and the comments of a closed story.
 * @param {String} [role] The role of the user deleting the object, by default it is determined from the session.
 * Never pass on request data here, because users could pretend to have another role.
 */
HopObject.prototype.leavePlaceholder = function(role) {
  // The role depends on the creator, so determine it before changing anything
  role || (role = HopObject.getDeletionRole(this));
  this.setTags(null);
  this.deleteMetadata();
  this.status = HopObject.DELETED;
  this.setMetadata('deletedBy', role);
  this.modified = new Date;
  // Do not keep who has deleted the object, e.g. it would become part of exports
  this.modifier = this.creator;
  this.clearCache();
  return;
};

/**
 * Returns the role in which an object was deleted.
 * @returns {String} The role, or `null` if it is unknown
 */
HopObject.prototype.getDeletedBy = function() {
  if (!this.isDeleted()) {
    return null;
  }
  var role = this.getMetadata('deletedBy');
  if (role) {
    return role;
  }
  // Placeholders created before roles were introduced only tell if it was the author
  return this.creator && this.modifier === this.creator ? HopObject.AUTHOR : null;
};
