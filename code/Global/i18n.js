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
 * @fileOverview Contains redefined or additional methods for
 * internationalization and localization.
 */

/**
 * This method is useful for disambiguation of messages (single words most of the time) that have different meanings depending on the context. Example: comment – the verb 'to comment' vs the noun 'a comment'.
 * @param {String} key The message ID.
 * @param {String} context The context of the message.
 * @returns {String}
 * @deprecated Use pgettext(context, key) instead
 */
function cgettext(key, context /*, value1, value2, ...*/) {
  var values = Array.prototype.slice.call(arguments, 2);
  return pgettext.apply(this, [context, key].concat(values));
}

/**
 * Helma macro wrapper for the gettext() method.
 * @param {Object} param The default Helma macro parameter object.
 * @param {String} text The text used as message ID.
 * @returns {String} Either the translated or the original text.
 * @see jala.i18n.gettext
 */
function gettext_macro(param, text /*, value1, value2, ...*/) {
  if (!text) {
    return;
  }
  var message = text.toString().replace(gettext_macro.REGEX, String.SPACE);
  var values = Array.prototype.slice.call(arguments, 2);
  if (param.context) {
    return pgettext.apply(this, [param.context, message].concat(values));
  }
  return gettext.apply(this, [message].concat(values));
}

/**
 * The regular expression used to reduce multiple whitespace characters.
 * @constant
 */
gettext_macro.REGEX = /\s+/g;

/**
 * Helma macro wrapper for the ngettext() method.
 * @param {Object} param The default Helma macro parameter object.
 * @param {String} singular The text used as the singular message ID.
 * @param {String} plural The text used as the plural message ID.
 * @returns String Either the translated or the original string.
 * @see jala.i18n.ngettext
 */
function ngettext_macro(param, singular, plural /*, value1, value2, ...*/) {
  if (!singular || !plural) {
    return;
  }
  var re = gettext_macro.REGEX;
  var args = [singular.toString().replace(re, String.SPACE), plural.replace(re, String.SPACE)];
  for (var i=3; i<arguments.length; i+=1) {
    args.push(arguments[i]);
  }
  return ngettext.apply(this, args);
}

/**
 * Helma macro wrapper for the markgettext() method.
 * @param {Object} param The default Helma macro parameter object.
 * @param {Object} singular The text used as the singular message ID.
 * @param {Object} plural The text used as the plural message ID.
 * @see jala.i18n.markgettext
 */
function markgettext_macro(param, singular, plural) {
  return markgettext.call(this, singular, plural);
}

// The gettext for this message is not found by the parser o_O
markgettext('Press CTRL & C to copy to clipboard.');

