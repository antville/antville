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
 * @fileOverview Global shortcuts for the translation functions of Jala.
 * Prototypes already call them while the global code is still loading, so
 * `Global.js` needs to import this file. That only works for files outside the
 * code directory, because Helma does not import those it knows already.
 */

/**
 * Global shortcuts for translations in code.
 * @see jala.I18n#gettext
 */
function gettext() {
  return jala.i18n.gettext.apply(jala.i18n, arguments);
}

/**
 * @see jala.I18n#ngettext
 */
function ngettext() {
  return jala.i18n.ngettext.apply(jala.i18n, arguments);
}

/**
 * @see jala.I18n#pgettext
 */
function pgettext() {
  return jala.i18n.pgettext.apply(jala.i18n, arguments);
}

/**
 * @see jala.I18n#npgettext
 */
function npgettext() {
  return jala.i18n.npgettext.apply(jala.i18n, arguments);
}

/**
 * @see jala.I18n#markgettext
 */
function markgettext() {
  return jala.i18n.markgettext.apply(jala.i18n, arguments);
}
