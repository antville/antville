# Antville macros and filters

A complete reference of the Helma macros and filters available in Antville – in the text of stories and comments, and in the skins of a site’s layout.

## Contents

1. [Who can use what](#who-can-use-what)
2. [Macro syntax](#macro-syntax)
3. [Macros in stories and comments](#macros-in-stories-and-comments)
4. [Handlers and page values](#handlers-and-page-values)
5. [Global macros](#global-macros)
6. [Macros of every object](#macros-of-every-object)
7. [Macros by object type](#macros-by-object-type)
8. [Filters](#filters)
9. [Date formats](#date-formats)
10. [Compatibility layer on antville.org](#compatibility-layer-on-antvilleorg)
11. [Internal macros](#internal-macros)
12. [Appendix: macros only on antville.org](#appendix-macros-only-on-antvilleorg)

## Who can use what

There are two places where macros are evaluated, with very different rules:

| Where | Who | What is allowed |
| --- | --- | --- |
| Text of stories and comments | Everyone who may write a story. In comments only trusted users and contributors: for everyone else, the HTML filter turns macros into plain text. | Only six macros: `file`, `image`, `link`, `poll`, `story.link` and `value`. **No filters**, no other macros – not even nested ones. |
| Skins of the site layout | Site owners and administrators (layout editing is restricted to the `owner` role; managers cannot edit the layout) | Every macro and filter in this document, except the [internal macros](#internal-macros), which only work on Antville’s own admin and settings pages. |

Anything else in story text – e.g. `<% site.title %>` or `<% image foo | uppercase %>` – is rejected with an error message (“Macro not allowed in sandbox”).

Layouts can override the skins of these object types: `Archive`, `Comment`, `File`, `Global`, `Image`, `Membership`, `Root` (on the root site only), `Site`, `Story` and `Tag`. The skins of all other types are part of Antville and can’t be changed.

## Macro syntax

### Basic form

A macro is enclosed in `<%` and `%>`:

```
<% name %>
<% handler.name %>
<% handler.name positional1 positional2 key=value key2="value with spaces" %>
```

- **Positional parameters** are separated by whitespace. Their meaning depends on the macro, e.g. `<% image logo thumbnail %>`.
- **Named parameters** are written as `key=value`. Many macros pass unknown named parameters on as HTML attributes, e.g. `<% image logo class="uk-align-right" alt="Our logo" %>`.
- Values with whitespace need **quotes**, either `"…"` or `'…'`.
- Macro and handler names are case-sensitive.

### Handlers

The part before the first dot decides which object the macro is called on. See [Handlers and page values](#handlers-and-page-values) for the full list. Between handler and macro name, further names can lead to related objects – `<% site.layout.image header %>`, `<% membership.user.gravatar %>`. Only the related objects listed with each object type are reachable this way.

### Properties

If an object has no macro of the given name, the object’s property of that name is rendered instead. That is how `<% story.name %>` or `<% story.requests %>` work. The useful properties are listed with each object type.

### Standard parameters

These named parameters work with every macro:

| Parameter | Effect |
| --- | --- |
| `prefix` | Text written before the output – only if there is output |
| `suffix` | Text written after the output – only if there is output |
| `default` | Text written if the output is empty |
| `encoding` | Encodes the output: `html`, `xml`, `form` (for form field values), `url` or `all` |
| `failmode` | `silent` suppresses the error message for an unknown macro; `verbose` always shows it. By default, the message is shown for macros of objects and suppressed for other handlers (like `request`). |

Example – a heading only if the story has a title:

```
<% story.title prefix="<h1>" suffix="</h1>" %>
```

### Nested macros

A parameter can itself be a macro:

```
<% gettext 'Posted by {0} at {1}' <% story.creator %> <% story.created time %> %>
<% story.link main <% story.title default=' ' %> %>
```

### Filters

The output of a macro can be passed through one or more filters with `|`:

```
<% story.title | uppercase %>
<% story.text | stripTags | clip 30 %>
```

Each filter takes the previous result as input and can have its own parameters. See [Filters](#filters).

### Comments and subskins

- `<% // anything %>` is a comment and renders nothing.
- `<% #name %>` starts a subskin named `name` inside a skin file. Subskins are addressed as `Type#name`, e.g. `Story#preview`. `<% skin #name %>` renders a subskin of the skin currently being rendered.

## Macros in stories and comments

Only these macros work in the text of stories and comments. Macros are evaluated first, then the text is converted from Markdown to HTML. Bare URLs in links are shortened to their domain name.

### `image`

Renders an image of the site.

```
<% image name %>
<% image name thumbnail %>
<% image othersite/name %>
<% image /name %>
```

- **First parameter:** the image name, or `site/name` for an image of another site, or `/name` for one of Antville’s built-in images (e.g. `/smallchaos`, `/rss.png`, `/favicon.png`).
- **Second parameter (mode):**
  - *(none)* – the `<img>` element.
  - `thumbnail` – the thumbnail, linked to the full image.
  - `popup` – like `thumbnail`, opens the image in a popup window (deprecated).
  - `box` – the image in its `Image#embed` skin (with caption); `skin=` selects another skin.
  - `url` – only the URL of the image.
- **Named parameters:** `fallback=` is the name of an image to use if the first one doesn’t exist. `link=` sets the link target for `thumbnail` and `box`. `width=`, `height=` and `border=` (in pixels) become inline styles; anything else (`alt`, `title`, `class`, …) becomes an attribute of the `<img>` element. Without `alt` and `title`, the image’s description is used.
- **On antville.org also:** `name=` instead of the first parameter, `as=` instead of the second, `linkto=` to link the image to a URL.

If the image doesn’t exist, users who may add images see a button to create it.

### `file`

Renders a file of the site.

```
<% file name %>
<% file name url %>
<% file name player %>
<% file othersite/name skin=preview %>
```

- **First parameter:** the file name, `site/name` for a file of another site, or `/name` for a static file of the root site.
- **Second parameter (mode):** *(none)* renders the `File#main` skin (a download link with size); `url` renders only the URL; `player` renders an audio or video player, depending on the file type (`File#audio`, `File#video`).
- **Named parameters:** `skin=` selects another `File#…` skin (`skin=preview` or `skin=File#preview`). On antville.org also `name=`, `as=` and `useskin=`.

If the file doesn’t exist, users who may add files see a button to create it.

### `poll`

Renders a poll of the site.

```
<% poll name %>
<% poll name link %>
<% poll name url %>
```

- *(none)* – the poll itself, with voting form or results.
- `link` – a link with the poll’s question as text. Points to the results if the poll is closed.
- `url` – only the URL.

### `link`

Renders a link to any URL.

```
<% link https://example.com "Example" %>
<% link to=https://example.com text="Example" class=external %>
```

- **First parameter** or `url=` (on antville.org also `to=`): the URL.
- **Second parameter** or `text=`: the link text. Without text, the URL is used.
- Other named parameters become attributes of the `<a>` element.

### `story.link`

Renders a link to the story or comment itself, or to one of its actions.

```
<% story.link . "Permalink" %>
<% story.link comment "Write a comment" %>
```

The link is only rendered if the visitor is allowed to perform the action. Without link text, the capitalised action name is used.

> **Open question:** in a comment, `story` refers to the comment, not to the story it belongs to. To be checked whether this is intended.

### `value`

Sets or renders a value – like a variable. See [`value`](#value-1) in the global macros.

```
<% value 'link color' %>
```

renders a value defined by the layout. A value set in a story (`<% value mood 'sunny' %>`) is visible to skins rendered after the story on the same page, e.g. the page skin. It doesn’t affect the stylesheet, which is a separate request – so the layout colours can’t be changed from a story.

## Handlers and page values

### Handlers

| Handler | Refers to | Available |
| --- | --- | --- |
| *(none)*, e.g. `<% image … %>` | A [global macro](#global-macros) | Always |
| `this` | The object whose skin is being rendered | Always |
| `site` | The current site | Always |
| `root` | The root site (antville.org itself) | Always |
| `layout` | The layout of the current site | Always |
| `membership` | The visitor’s membership of the current site. Also present for visitors who aren’t logged in or aren’t members (then without role). | Always |
| `story`, `comment`, `image`, `file`, `poll`, `choice`, `tag`, `archive`, `user`, … | The object of that type being rendered, or the nearest one among its parents | In skins of or below that object |
| `parent` | The story or comment being replied to | In the comment form |
| `list` | The paged list of tagged items, see [Tag pages](#tag-pages-list) | On tag pages |
| `members`, `membermgr`, `day` | The site’s member list; the current archive page | On antville.org (compatibility layer) |
| `response` | Values prepared for the page, see below | Always |
| `request` | Request parameters, e.g. `<% request.q encoding="form" %>` | Always |
| `param` | Parameters passed to the current skin, e.g. `<% param.index %>` | When the skin was given parameters |
| `session` | Data stored in the visitor’s session | Always |

### Page values (`response`)

| Macro | Value |
| --- | --- |
| `response.title` | Title of the page |
| `response.body` | Main content of the page |
| `response.message` | A one-time notice, e.g. “The story was saved” |
| `response.error` | An error message |
| `response.meta` | `<meta>` elements for the page (description, Open Graph) |
| `response.links` | `<link>` elements, e.g. for feeds |
| `response.description` | Short description of the page |
| `response.type`, `response.schema` | Content type and schema.org type of the page |
| `response.images`, `response.videos` | Open Graph `<meta>` elements for images and videos of the page |
| `response.list`, `response.pager`, `response.count` | List, page navigation and number of items on list pages |
| `response.action` | URL a form is sent to |
| `response.result` | Search results |
| `response.diff` | Differences on the layout comparison page |
| `response.storylist`, `response.prevpage`, `response.nextpage` | Stories and page links of the archive (antville.org, compatibility layer) |

## Global macros

These need no handler.

#### `breadcrumbs`

Renders a breadcrumb navigation for the current page.

```
<% breadcrumbs ' › ' %>
<% breadcrumbs separator=' / ' %>
```

Default separator: ` : `. Old name: `linkedpath`.

#### `count`

Renders the number of items in a collection passed as a nested macro.

```
<% count <% site.self stories %> %>
```

#### `file`, `image`, `poll`, `link`

As described in [Macros in stories and comments](#macros-in-stories-and-comments).

#### `gettext`, `ngettext`, `markgettext`

Translate a text into the language of the site (where Antville has a translation).

```
<% gettext Comments %>
<% gettext 'Posted by {0}' <% story.creator %> %>
<% ngettext '{0} comment' '{0} comments' <% story.comments count %> %>
```

`{0}`, `{1}`, … are replaced by the following parameters. `context=` selects a translation context. `markgettext` only marks a text for translation and renders nothing.

#### `href`

Renders the full URL of the current page.

#### `if`

A simple comparison:

```
<% if <% user %> is true then 'Hello' else <% site.link members/login 'Log in' %> %>
```

The words `is`, `then` and `else` are just for readability. Both values are compared as text. Any value or result can be a nested macro.

#### `list`

Renders a list of objects, each in a preview skin. The second parameter limits the number of items (default 25, maximum 100).

```
<% list stories 10 %>
<% list blog/comments 5 %>
<% list featured skin=Story#teaser %>
```

| First parameter | Lists | Default skin |
| --- | --- | --- |
| `stories` | The most recent stories | `Story#preview` |
| `featured` | Stories shown on the front page | `Story#preview` |
| `postings` | Recent stories and comments | `Story#preview` |
| `comments` | Recent comments | `Story#preview` |
| `images` | Recent images | `Image#preview` |
| `tags` | Tags | `$Tag#preview` |
| `sites` | Sites of the whole Antville | `Site#preview` |
| `updates` | The latest story of recently updated sites | `Story#preview` |
| `macros` | Meant for an overview of the story macros, but the skin it renders (`$Stories#macros`) no longer exists – don’t use | – |

`site/type` lists objects of another site, e.g. `blog/stories`. If there is no public site of that name, nothing is listed. Only objects the visitor is allowed to see are listed. `skin=` selects another skin.

There is no `site.list` macro: `<% list stories %>` already lists the current site’s stories. Other list macros:

| Macro | Lists |
| --- | --- |
| `<% stories.list top %>` | The most read stories of the site |
| `<% tags.list %>` | Tags, paged (see [Tags](#tags-and-tag)) |
| `<% user.list sites %>` | The sites of the logged-in user, most recently updated first |
| `<% list.render %>` and friends | The tagged items on a tag page (see [Tag pages](#tag-pages-list)) |
| `<% site.loop collection=stories skin=preview %>` | Any collection of an object (see [`loop`](#macros-of-every-object)) |

#### `now`

Renders the current date and time. See [Date formats](#date-formats).

```
<% now 'd MMMM yyyy' %>
```

#### `property`

Renders a setting of the Antville installation, e.g. `<% property search.provider %>`. Only the settings listed in `propertyMacro.allowed` in `app.properties` are rendered (by default `captcha.sitekey` and `search.provider`); for any other name the macro renders nothing.

#### `random`

Renders a random site, story or image – or, without a parameter, something fitting the skin it is in.

```
<% random site %>
<% random story tag=essay %>
<% random myblog/image gallery=cats url %>
<% random %>
```

- **No parameter:** in the skin of a story or comment, a random comment of that story; in the skin of a tag, a random item with that tag; everywhere else, a random story from the front page of the current site.
- **First parameter:** `site`, `story` or `image`, optionally with a site name: `site/story`. Random stories are taken from the stories on the front page.
- `tag=` restricts stories to a tag, `gallery=` restricts images to a gallery.
- `url` as second parameter renders only the URL; otherwise `skin=` (default `…#preview`) is rendered.

#### `skin`

Renders a skin.

```
<% skin Site#navigation %>
<% site.skin Site#search %>
<% story.skin Story#date %>
```

With a handler, the skin is rendered for that object. `restricted=true` renders it only if the visitor is allowed to call the action of the same name.

#### `story`

Renders another story.

```
<% story 1810 %>
<% story blog/1971 link %>
<% story 1810 skin=preview %>
<% story 1810 skin=Story#preview %>
```

The first parameter is the story ID or name, or `site/id`. Modes: *(none)* renders the `$Story#embed` skin (or `skin=`), `link` a link with the title (or `text=`), `url` only the URL. Only stories the visitor may see are rendered. On antville.org also `name=`, `as=`, and `skin=display` as old name of `content`.

#### `user`, `username`

`<% user %>` returns `true` if the visitor is logged in – useful with `if`. `<% username %>` renders the name of the logged-in user. (With the compatibility layer, `as=link` and `as=url` also work.)

#### `value`

Sets a value in one skin and renders it in a skin rendered later.

```
<% value 'link color' '#ff4040' %>   (set)
<% value 'link color' %>             (render)
```

Names are case-insensitive. Values are defined at the start of each request by the `Site#values` skin; the default layout defines its colours and fonts there. Values whose names end in `color` get a colour picker on the layout page.

#### `version`

Renders the Antville version, e.g. `1.6`. A parameter selects another part: `major`, `minor`, `bugfix`, `development`, `hash` (commit) or `date` (build date).

#### `write`

Renders its parameter: `<% write 'Hello' %>` or `<% write text='Hello' %>`. Useful with `prefix`, `suffix` or filters.

## Macros of every object

These work with every handler that refers to an object – `site`, `story`, `comment`, `image`, `file`, `poll`, …

| Macro | Renders |
| --- | --- |
| `created`, `modified` | Date of creation or last modification. The first parameter or `format=` is a [date format](#date-formats). |
| `creator`, `modifier` | Name of the creator or last editor. `link` links it to the user’s website: `<% story.creator link %>`. `url` renders only that URL; `gravatar` (creator only) the URL of the user’s Gravatar image. The form `as=link` is old and only kept for compatibility. |
| `href` | URL of the object, or of an action: `<% story.href edit %>`. |
| `id` | ID of the object. |
| `kind` | Translated type name of the object (e.g. “story”). |
| `link` | Link to the object or one of its actions: `<% story.link edit 'Edit' class=uk-button %>`. Only rendered if the visitor is allowed to perform the action. `.` or `main` link the object itself. On antville.org: `to=` with a full URL links there; without link text, the capitalised action name is used. |
| `loop` | Renders each child in a skin: `<% site.loop collection=stories skin=preview limit=10 %>`. Also `sort=`, `order=` (`asc`, the default, or `desc`), `itemPrefix=`, `itemSuffix=`. |
| `macro` | The macro code for embedding the object in a story, e.g. `<% image logo %>` (stories, images, files and polls). |
| `metadata` | A metadata field of the object: `<% story.metadata name %>`. For debugging, **administrators only**; passwords and the like are never shown. |
| `self` | The object itself, or one of its collections: `<% site.self stories %>`. Useful as a nested macro. Other properties are shown to **administrators only**, for debugging; passwords and the like never. |
| `size` | Number of children: `<% site.images.size %>`. (A text variant with a noun as parameter exists in Helma but pluralises naively and renders “undefined” without `one=`/`none=` – don’t use it.) |
| `skin` | Renders a skin of the object (see global [`skin`](#skin)). |
| `source` | The `$HopObject#source` skin (a link to the original site) if the object belongs to another site than the current one. |
| `switch` | `<% story.switch name=propertyName on="yes" off="no" %>` – renders `on` if the property is set, otherwise `off`. |
| `type` | Type name of the object (e.g. `Story`). |

### Form macros

These render form fields for a property of the object. They take the property name as first parameter; other named parameters become HTML attributes. The field is pre-filled with the current value, or with the value just submitted. They are mostly useful in `Comment#edit`.

| Macro | Renders |
| --- | --- |
| `input` | `<input>`: `<% comment.input title class=uk-width-1-1 %>` |
| `textarea` | `<textarea>`: `<% comment.textarea text rows=10 %>` |
| `select` | `<select>` with the possible values of the property (disabled if there is only one) |
| `checkbox`, `radiobutton` | A checkbox or radio button; `label=` adds a `<label>` |
| `upload` | A file upload field |

## Macros by object type

Each section lists the macros of one object type, the related objects reachable from it (e.g. `site.layout`), and its useful properties. **Metadata macros** render a stored field of the object; they are generated automatically for each field.

### `site`

Reachable via `site.`: `archive`, `comments`, `files`, `galleries`, `images`, `layout`, `members`, `polls`, `stories`, `tags`.

| Macro | Renders |
| --- | --- |
| `stories` | The stories on the front page, or a welcome text if there are none. |
| `calendar` | A calendar of the archive (only if the archive is public). |
| `age` | Age of the site in days. |
| `diskspace` | Disk space used or still free. |
| `static` | URL of a static file of the site: `<% site.static name %>`. |
| `link` | Link to the site or a part of it: `<% site.link images 'Images' %>`. On antville.org also `to=`: `<% site.link to=stories/my-story %>`, a full URL, or the special targets `mostread` (top stories) and `layouts`. Only rendered if the visitor is allowed to see the target. |
| `skin` | As above. On antville.org, `Site#stylesheet` is never rendered inline (the layout’s CSS is always linked), and `Site#javascript` is embedded once via a `<script>` element. |
| `image` | Same as the global [`image`](#image) macro (antville.org). |
| `title` | Title of the site. On antville.org: `linkto=` links it to an action of the site. |
| `tagline` | Subtitle of the site. |

**Metadata macros:** `title`, `tagline`, `locale`, `timeZone`, `pageSize` (stories per page), `pageMode`, `commentMode`, `archiveMode`, `notificationMode`, `robotsTxtMode`, `callbackMode`, `callbackUrl`, `imageDimensionLimits`, `closed`, `configured`, `notified`, `spamfilter`, `trollFilter`, `notes`, `export`, `exportError`, `import_id`, `job`. Most of them are settings and only of interest on settings pages.

**Properties:** `name`, `status`, `mode`.

### `root`

The root site has all macros of [`site`](#site), plus:

Reachable via `root.`: `admin`, `api`, `sites`, and everything reachable from a site.

| Macro | Renders |
| --- | --- |
| `link` | Like `site.link`; `<% root.link create 'New site' %>` renders the link to create a site, if the visitor may. |

**Metadata macros** (settings of the installation): `creationScope`, `creationDelay`, `loginScope`, `notificationScope`, `probationPeriod`, `phaseOutMode`, `phaseOutGracePeriod`, `phaseOutNotificationPeriod`, `quota`, `replyTo`, `termsStory`, `privacyStory`.

### `story`

Reachable via `story.`: `site`, `metadata`.

| Macro | Renders |
| --- | --- |
| `title`, `text` | Title and text of the story, unformatted. Render the text with `<% story.text \| story.format markdown %>`. |
| `abstract` | A short summary of title and text. `limit=` sets the number of words (default 10). |
| `comments` | *(no mode)* all comments in the `Comment#main` skin; `count` (or `size`) the number of comments; `link` a link “3 comments” to the comments; `summary` the same as text without a link. Nothing if comments are disabled. |
| `tags` | The story’s tags, comma-separated. `link` links each tag; `count` renders the number of tags. |
| `referrers` | Table of referring sites – only visible to the owner and administrators. `limit=` (max. 100). |
| `link` | As for every object. On antville.org, the action `rotate` publishes, hides or closes the story, with the texts `publish=`, `hide=`, `close=`. |

**Properties:** `name`, `requests` (number of views), `status`, `mode`, `commentMode`.

Story filters (`story.format` etc.) are listed under [Filters](#story-text).

### `comment`

Comments have all macros of [`story`](#story), plus the ones below.

Reachable via `comment.`: `story` (the story it belongs to), `top` (the top-level comment of a thread), `related` (other comments by the same author), `site`, `metadata`.

| Macro | Renders |
| --- | --- |
| `text` | The text, or a notice if the comment was removed. |
| `creator`, `modifier` | As for every object, but nothing for removed comments. |
| `meta` | The `Comment#meta` skin, for public comments only. |
| `badge` | “Admin”, “Owner”, “Manager” or “Contributor” badge of the author. |
| `level` | Nesting depth of a reply. |

### `image`

Reachable via `image.`: `site`.

| Macro | Renders |
| --- | --- |
| `render` | The `<img>` element; same attributes as the [`image`](#image) macro. |
| `thumbnail` | The thumbnail `<img>` element. |
| `url` | URL of the image. |
| `contentLength` | File size in KB. |
| `description` | The description, or `default=`, or the source of an image from the web. |
| `tags` | Tags of the image. |
| `macro` | The macro code for embedding the image (`<% image name %>`, or `<% layout.image name %>` for layout images). |

**Metadata macros:** `width`, `height`, `thumbnailWidth`, `thumbnailHeight`, `thumbnailName`, `fileName`, `contentType`, `contentLength`, `description`, `origin` (source URL).

**Properties:** `name`.

Antville’s built-in images (`<% image /name %>`) only support `render`, `thumbnail` and `url`; some of them are rendered as CSS sprites (`<i class="av-sprite …">`).

### `file`

| Macro | Renders |
| --- | --- |
| `url` | URL of the file. |
| `contentLength` | File size in KB. |
| `contentType` | MIME type; `generic` renders a generic type (e.g. `audio`). |
| `description` | The description, or `default=`, or the source of a file from the web. |

**Metadata macros:** `url`, `fileName`, `contentType`, `contentLength`, `description`.

**Properties:** `name`, `requests` (number of downloads).

### `poll` and `choice`

Reachable via `poll.`: `site`.

| Macro | Renders |
| --- | --- |
| `poll.link` | Like the general `link`; links to the results if the poll is closed. |
| `poll.votes` | Total number of votes. |
| `poll.closed` | Date the poll was closed ([date format](#date-formats) as parameter). |
| `choice.votes` | Votes for a choice. With a parameter, scaled: `100%` gives the share in percent, a number scales relative to the most popular choice (e.g. for bar widths). |
| `choice.selected` | `true` if the visitor voted for this choice. |

**Properties:** `poll.question`, `poll.status`, `choice.title`.

### `layout`

Reachable via `layout.`: `skins`.

| Macro | Renders |
| --- | --- |
| `image` | An image of the layout: `<% layout.image header %>`. `url` or `thumbnail` as mode (`as=` is the old form, kept for compatibility), `fallback=` like `image`; on antville.org also `name=` and `linkto=`. |

**Metadata macros:** `origin`, `originator`, `originated` (where an imported layout came from).

**Properties:** `mode`.

### `archive`

| Macro | Renders |
| --- | --- |
| `archive.link` | `previous` or `next` – link to the previous or next archive page. |
| `archive.stories` | Stories of the current archive page, grouped by day (`Story#date` before each new day, `Story#preview` for each story). |

### `tags` and `tag`

`tags` is reachable via `site.tags` or `site.galleries`.

| Macro | Renders |
| --- | --- |
| `tags.list` | List of tags (`limit=`; second parameter: skin, default `$Tag#listItem`). |
| `tags.alphabet` | A–Z navigation (only with 50 or more tags). |
| `tags.pager` | Page navigation. |
| `tag.size` | Number of objects with this tag. |
| `tag.type` | Type of the tag (`Story` or `Image`). |
| `tag.permission` | `true` if the visitor may perform the action given as parameter: `<% tag.permission rename %>`. |

**Properties:** `tag.name`. In lists of tagged items, `tagged`, `story` and `image` lead to the tagged object.

### Tag pages: `list`

On the page of a single tag (e.g. `/tags/travel`), the handler `list` refers to the paged list of everything with that tag. It doesn’t exist on other pages, and it is unrelated to the global `<% list … %>` macro.

| Macro | Renders |
| --- | --- |
| `list.render` | Each item of the current page in the skin given by `skin=`. |
| `list.prevLink`, `list.nextLink` | Link to the previous or next page; `text=` sets the link text. Renders nothing on the first or last page, so `default=` can show a disabled button. |
| `list.pageNavigation` | Links to all pages. |
| `list.currentPage`, `list.totalPages` | Current page number, number of pages. |
| `list.currentStart`, `list.currentEnd` | Position of the first and last item on the current page. |
| `list.size` | Number of items. |
| `list.limit` | Items per page. |

### `membership`

Reachable via `membership.`: `user`.

| Macro | Renders |
| --- | --- |
| `status` | The login status box: `Membership#status` for logged-in users, `Membership#login` otherwise. |
| `role` | Translated role of the visitor on the site. |

**Properties:** `name`, `role`.

Filter: `membership.link` – see [Links](#links).

### `user`

| Macro | Renders |
| --- | --- |
| `gravatar` | URL of the user’s Gravatar image. |
| `list sites` | The sites of the logged-in user, most recently updated first. |
| `email` | E-mail address – only for administrators (with the compatibility layer also for the user themselves). |
| `name` | Name; on antville.org `as=link` links it to the user’s website. |
| `url` | Website of the user. |

**Properties:** `status`. The macros `hash`, `salt` and `password` are disabled.

### `stories`

| Macro | Renders |
| --- | --- |
| `stories.list top` | The most read stories, each in the `$Story#top` skin. |

## Filters

Filters change the output of a macro: `<% macro | filter param %>`. They only work in layout skins, not in story text.

### Text

| Filter | Effect |
| --- | --- |
| `lowercase`, `uppercase` | Converts to lower or upper case. |
| `capitalize` | First letter in upper case. |
| `titleize` | First letter of each word in upper case. |
| `trim` | Removes leading and trailing whitespace. |
| `clip` | Removes HTML and shortens to a number of words: `clip 20 '…'`. Parameters: limit (default 20), replacement for the cut text (default `…`), delimiter as regular expression (default whitespace). |
| `truncate` | *Deprecated*, logs a warning. Shortens to a number of characters: `truncate 100 '…'` (or `limit=`, `clipping=`). Use `clip`, which counts words. |
| `substring` | Part of the text: `substring 0 10` (or `from=`, `to=`). |
| `replace` | Replaces a regular expression: `replace 'foo' 'bar'` (or `old=`, `new=`). |
| `default` | Renders the parameter if the output is empty: `default 'untitled'`. |
| `stripTags` | Removes HTML tags. |
| `script` | Removes `<script>` elements and HTML comments. |
| `linebreakToHtml` | Replaces line breaks with `<br />`. |

### Encoding

| Filter | Effect |
| --- | --- |
| `escapeHtml` (short: `h`) | Escapes `&`, `"`, `<`, `>`. |
| `escapeXml` | Escapes for XML. |
| `escapeUrl` | URL-encodes (optional charset parameter). |
| `escapeJavaScript` | Escapes quotes and line breaks for JavaScript strings. |
| `json` | Converts to JSON. |

### Dates and numbers

| Filter | Effect |
| --- | --- |
| `format` | Formats a date ([date formats](#date-formats)) or number (`#,###.00`): `<% story.created \| format short %>`. |
| `dateFormat` | *Deprecated*, logs a warning. Formats a date with a pattern. Use `format 'yyyy-MM-dd'`. |
| `age` | A date as relative age (“3 days ago”). |
| `expiry` | A future date as relative time (“in 3 days”). |

### Links

| Filter | Effect |
| --- | --- |
| `link` | Links the output to a URL: `<% site.title \| link https://example.com %>`. Without a parameter, the output itself is the URL. |
| `site.link`, `story.link`, … | Links the output to the object or one of its actions: `<% site.title \| site.link %>`, `<% story.title \| story.link edit %>`. |
| `membership.link` | Links the output to the visitor’s website, if set. |

### Story text

These are called on a story (or comment) and render text like in a story:

| Filter | Effect |
| --- | --- |
| `story.format` | `markdown`: macros, Markdown, shortened link texts – the full rendering. Without a mode: macros, paragraphs from blank lines, shortened link texts. `quotes`: removes HTML and escapes quotes (for attributes). `image`: renders the image of that name. |
| `story.markdown` | Converts Markdown to HTML. |
| `story.macro` | Evaluates the allowed story macros. |
| `story.linebreak` | Turns blank lines into paragraphs. |
| `story.url` | Shortens link texts to the domain. `plain` keeps the start of the path (`limit=`), `extended` shows file name and domain. |

## Date formats

Wherever a date format is accepted (`created`, `modified`, `now`, `poll.closed`, the `format` filter …):

| Format | Example |
| --- | --- |
| *(none)* or `full` | Date and time, long – in the language of the site |
| `long`, `medium`, `short` | Date and time, shorter |
| `date` | Only the date, long |
| `time` | Only the time |
| `iso` | ISO 8601 |
| `text` | Relative: “3 days ago”, “yesterday” |
| `expiry` | Relative future: “in 3 days” |
| anything else | A [Java date pattern](https://docs.oracle.com/javase/8/docs/api/java/text/SimpleDateFormat.html), e.g. `'d MMMM yyyy, HH:mm'` |

Dates use the language and time zone of the site.

## Compatibility layer on antville.org

antville.org loads a compatibility layer so layouts from older Antville versions keep working. It changes some current macros (noted above with “on antville.org”) and adds the old ones below. Don’t use the old macros in new layouts; the replacement is given where there is one.

### Old names for current values

These render the same as the current macro or property:

| Old | Current |
| --- | --- |
| `*.createtime`, `*.modifytime` | `created`, `modified` |
| `*.url` (most objects) | `href` |
| `site.alias`, `image.alias`, `layout.alias` | `name` |
| `site.showdays` | `site.pageSize` |
| `image.fileext`, `image.filesize`, `image.alttext` | `contentType`, `contentLength`, `description` |
| `image.code` | `image.macro` |
| `layout.parent` | the layout it was copied from |
| `membership.username`, `membership.user` | `membership.name`, `membership.user` handler |
| `skin.proto` | `skin.prototype` |
| `linkedpath` | `breadcrumbs` |
| `story.backlinks`, `site.listReferrers` | `story.referrers` |

### Global

| Macro | Renders | Instead |
| --- | --- | --- |
| `logo` | An Antville logo image: `<% logo smallchaos %>` | `image /name` |
| `spacer` | A transparent 2×2 pixel image | CSS |
| `input` | A form field; `type=` selects `textarea`, `checkbox`, `submit`, `password`, `radio`, `file` | form macros |
| `storylist`, `imagelist` | Recent stories or images; `of=` another site, `limit=` | `list stories`, `list images` |
| `sitelist` | Sites (`limit=`, max. 25) | `list sites` |
| `topiclist` | Tags; `of=` another site | `list tags` |
| `message` | Translates a text (`text=`, `plural=`). `values=` fills `{0}`, `{1}`, … by name and only works for administrators. | `gettext`, `ngettext` |
| `fakemail` | Random fake e-mail addresses as spam-bot bait (`number=`, max. 50; `delimiter=`) | – |
| `imageoftheday`, `support` | Nothing (broken or empty) | – |

### `site`

| Macro | Renders | Instead |
| --- | --- | --- |
| `loginstatus` | The login status box | `membership.status` |
| `navigation` | The `Site#navigation` skin; `for=contributors` or `for=admins` the corresponding navigation skin | `site.skin` |
| `searchbox` | The `Site#search` skin | `site.skin Site#search` |
| `xmlbutton` | An RSS button linked to the feed | `site.link rss.xml` |
| `lastupdate` | Date of the last change (`format=`) | `site.modified` |
| `membercounter` | Number of members | `site.members.size` |
| `history` | Recent postings in `Story#history` (`show=` number or type, `limit=`, max. 50) | `list postings` |
| `monthlist` | Links to the archive months (`limit=`, `format=`, `itemprefix=`, `itemsuffix=`) | – |
| `online`, `usermaycontrib`, `hasdiscussions`, `showarchive`, `enableping` | “yes” or “no” for a site setting; `as=editor` a checkbox | – |
| `localechooser`, `timezonechooser` | A drop-down for language or time zone | – |
| `preferences` | A metadata field (`name=`); `as=editor` an input field | – |
| `email` | Nothing (sites no longer have an address) | – |

### `story`

| Macro | Renders | Instead |
| --- | --- | --- |
| `content` | A part of the story: `part=title` or `part=text`; `as=plaintext`, `alttext`, `link`, `image` or `editor`; `limit=`, `clipping=`, `fallback=` | `story.title`, `story.text \| story.format markdown`, `clip` |
| `summary` | First words of the story, linked (`limit=`, default 15) | `story.abstract` |
| `commentcounter` | “no comments”, “one comment”, “3 comments”, linked (`no=`, `one=`, `more=`, `as=link`/`text`) | `story.comments link` |
| `commentlink` | Link to write a comment (`text=`) | `story.link comment` |
| `discussions` | “yes”/“no” for comments; `as=editor` a checkbox | – |
| `commentform` | The comment form, or a login link | `story.skin Comment#edit` |
| `reads` | Number of views | `story.requests` |
| `createtime` | Date of creation; `as=link` links it to the archive day; `as=editor` an input field | `story.created` |
| `editlink`, `deletelink`, `viewlink` | Link to edit, delete or view (`text=`, or `image=` for an image as link) | `story.link edit` etc. |
| `onlinelink` | Link to publish or close | `story.link rotate` |
| `online` | “online” or “offline” (`yes=`, `no=`) | `story.status` |
| `location` | “site” for front-page stories, otherwise a link “topic” to the first tag | – |
| `topic` | The first tag; `as=link` linked, `as=image` the image `topic_<tag>` | `story.tags` |
| `topicchooser`, `addtofront`, `editableby` | Old story editor fields | – |

### Other objects

| Macro | Renders | Instead |
| --- | --- | --- |
| `comment.replylink` | Link to reply | `comment.link comment` |
| `image.show` | The image; `as=thumbnail` the thumbnail linked to the image page | `image.render`, `image.thumbnail` |
| `image.gallery`, `image.topic` | The first tag of the image | `image.tags` |
| `image.editlink`, `image.deletelink` | Links to edit or delete | `image.link edit` |
| `image.topicchooser`, `image.replacelink` | Old editor field; nothing | – |
| `file.alias` | Name; `as=link` linked, `as=editor` an input field | `file.name` |
| `file.filesize` | File size | `file.contentLength` |
| `file.mimetype`, `file.filetype` | MIME type; file extension | `file.contentType` |
| `file.clicks` | “no downloads”, “one download”, “3 downloads” (`no=`, `one=`, `more=`) | `file.requests` |
| `file.editlink`, `file.deletelink`, `file.viewlink` | Links | `file.link edit` etc. |
| `poll.question` | The question; `as=editor` a text area | `poll.question` property |
| `poll.choices` | The choices as radio buttons | `poll` macro |
| `poll.results` | The results with bars (`no=`, `one=`, `more=`) | `poll` macro |
| `poll.total` | “3 votes” (`no=`, `one=`, `more=`) | `poll.votes` |
| `poll.closetime` | Date the poll was closed | `poll.closed` |
| `poll.editlink`, `poll.deletelink`, `poll.viewlink`, `poll.closelink` | Links | `poll.link edit` etc. |
| `membership.level` | Role; `as=editor` a drop-down | `membership.role` |
| `membership.url` | Website of the member; `as=link` linked | – |
| `membership.editlink`, `membership.deletelink`, `membership.unsubscribelink` | Links | `membership.link edit` etc. |
| `members.membership` | Role of the visitor | `membership.role` |
| `members.subscribelink`, `members.subscriptionslink` | Links to subscribe; to the visitor’s subscriptions | `site.link subscribe` |
| `root.sitecounter` | Number of public sites (`count=all` all sites; `no=`, `one=`, `more=`) | `root.sites.size` |
| `layout.title`, `layout.description` | Title and description of the layout (`as=editor`, `linkto=`, `limit=`) | – |
| `layout.shareable` | “yes”/“no” | – |
| `layout.testdrivelink`, `layout.deletelink`, `layout.activatelink` | Links | – |
| `user.name`, `user.url` | Name (`as=link`), website (`as=editor`) | – |

## Internal macros

These are used by Antville’s own pages (administration, settings, layout editor) and are only listed for completeness. They don’t work or make no sense in layouts.

| Macro | Purpose |
| --- | --- |
| `admin.href`, `admin.link`, `admin.skin`, `admin.items`, `admin.dropdown` | Administration pages; only for administrators |
| `layout.values` | The list of layout values on the layout page |
| `layout.sandbox` | The layout test-drive switch |
| `skin.status`, `skin.content`, `skin.macro`, `skin.custom` | Skin list and skin editor (“inherited”/“modified”, source code, `<% skin … %>` code, custom skin) |
| `site.spamfilter` | The site’s spam filter list as JSON, for the comment form script |
| `poll.input choices` | Choice fields in the poll editor |
| `context.*`, `item.*`, `sender.*`, `subscription.*`, `file.*` (export) | Handlers of e-mail notifications, admin lists and export pages |

## Appendix: macros only on antville.org

These are defined locally on the antville.org server, not in Antville itself, so they aren’t available on other installations:

| Macro | Renders |
| --- | --- |
| `then` | The date 20 years ago (date pattern as parameter). |
| `timeWarp count` / `timeWarp list` | Number of sites older than 20 years / their stories from 20 years ago. |
| `admins` | Names of all administrators. |
| `cookie` | Sets or renders a cookie. |
| `jackson` | A specific account balance link (internal use). |
