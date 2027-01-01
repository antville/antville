// The Antville Project
// http://code.google.com/p/antville
//
// Copyright 2001–2026 by the Workers of Antville.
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

// Apply with enabled updater repository using `npm run patch:apply 20261231`

var sql = new Sql;

// Remember when an account was used the last time; until now, logging in updated the modification date
sql.execute('alter table account add column accessed ' + (Sql.dbType === 'mysql' ? 'datetime' : 'timestamp'));
sql.execute('update account set accessed = modified');
