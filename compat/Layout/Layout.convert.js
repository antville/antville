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

Layout.prototype.convert_action = function() {
  if (req.isPost() && req.data.save && req.data.file) {
    var mime = req.data.file;
    var name = mime.normalizeFilename(mime.name);
    var prefix = "antville.layout.import.";
    var dir, file, data;
    try {
      dir = java.nio.file.Files.createTempDirectory(prefix).toFile();
      file = java.io.File.createTempFile(prefix, ".zip");
      mime.writeToFile(file.getParent(), file.getName());
      var zip = new helma.Zip(file);
      zip.extractAll(dir);
      Layout.convert(dir);
      zip = new helma.Zip();
      zip.add(dir);
      zip.close();
      data = zip.getData();
    } catch (ex) {
      res.message = ex;
      app.log(ex);
    } finally {
      file && file["delete"]();
      dir && new helma.File(dir.toString()).removeDirectory();
    }
    if (!data) {
      // Redirecting also discards any partial output of the conversion
      res.redirect(this.href(req.action));
    }
    res.contentType = "application/zip";
    res.setHeader("Content-Disposition",
        "attachment; filename=" + name.replace(/(\..*)$/, ".converted$1"));
    res.writeBinary(data);
    return;
  }

  res.data.title = gettext("Convert Layout");
  res.data.body = this.renderSkinAsString("$Layout#convert");
  this.site.renderSkin("Site#page");
  return;
}

Layout.convert = function(fpath) {
  // Incomplete archives may lack some of the directories
  var list = function (dir) {
    return dir.list() || [];
  };

  // Some files are encoded in Windows-1252, even if they are declared as UTF-8
  var readText = function (file) {
    var bytes = java.nio.ByteBuffer.wrap(file.toByteArray());
    var text;
    try {
      text = java.nio.charset.StandardCharsets.UTF_8.newDecoder().decode(bytes);
    } catch (ex) {
      bytes.rewind();
      text = java.nio.charset.Charset.forName("windows-1252").decode(bytes);
    }
    return String(text.toString()).replace(/^\uFEFF/, "");
  };

  // Archives created on Windows may contain names like “skins\Site\page.skin”,
  // which are extracted as plain files; move them to the proper directories
  var base = new java.io.File(fpath.toString()).getCanonicalFile();
  for (let fname of list(new helma.File(fpath.toString()))) {
    if (fname.includes("\\")) {
      let target = new java.io.File(
        base,
        fname.replace(/\\/g, "/")
      ).getCanonicalFile();
      if (!target.toPath().startsWith(base.toPath())) {
        throw Error("File is outside of the layout directory: " + fname);
      }
      target.getParentFile().mkdirs();
      java.nio.file.Files.move(
        new java.io.File(base, fname).toPath(),
        target.toPath()
      );
    }
  }

  // Code copied from global convert.js file in updater app
  // ******************************************************
  var styles = LAYOUT_STYLES;

  var values = function (data) {
    // The preferences are untrusted input: only accept the object created by
    // Xml.read(), and never evaluate them as code
    if (!(data instanceof HopObject)) {
      throw Error(
        gettext("Sorry, this layout is not compatible with Antville.")
      );
    }

    res.push();
    for (var key in styles) {
      var name = styles[key];
      var value = String(data[key]).toLowerCase();
      if (key.endsWith("color") && !helma.Color.COLORNAMES[key] &&
          !value.startsWith("#")) {
        value = "#" + value;
      }
      value = value.replace(/([0-9]+) +px/, "$1px");
      res.writeln('<% value "' + name + '" "' + value + '" %>');
    }
    return res.pop();
  }

  var quote = function(str) {
    if (str === null) {
      return str;
    }
    return "'" + str.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
  }

  var clean = function(source) {
    if (source) {
      // Renaming prototype and skin names in skin macros
      var re = /(<%\s*)([^.]+)(\.skin\s+name="?)([^"\s]+)/g;
      source = source.replace(re, function() {
        var $ = arguments;
        var skin = rename($[2].capitalize(), $[4]);
        if (skin) {
          // THIS LINE DIFFERS FROM THE UPDATER APP!
          return $[1] + skin.prototype.toLowerCase() + $[3] +
              skin.prototype + "#" + skin.name;
        }
        return $[0];
      });
      // Replacing layout.* macros with corresponding value macros
      source = source.replace(/(<%\s*)layout\.([^\s]+)/g, function() {
        var value = styles[arguments[2]];
        if (value) {
          return arguments[1] + "value " + quote(value);
        }
        return arguments[0];
      });
      return source;
    }
  }
  // ***********************************
  // End of code copied from updater app

  var rename = function(proto, name) {
    var allowed = ["Comment", "Day", "File", "Global", "Image",
        "MemberMgr", "Membership", "Site", "Story", "Topic"];
    if (allowed.indexOf(proto) < 0) {
      return;
    }

    switch (proto) {
      case "Comment":
      name === "toplevel" && (name = "main");
      break;

      case "Day":
      proto = "Archive";
      break;

      case "MemberMgr":
      case "Membership":
      if (name === "statusloggedin") {
        name = "status";
      } else if (name === "statusloggedout") {
        name = "login";
      } else if (proto === "MemberMgr") {
        // FIXME: This return causes errors on Ubuntu?!?
        //return;
      }
      break;

      case "Site":
      if (name === "searchbox") {
        name = "search";
      } else if (name === "style") {
        name = "stylesheet";
      }
      break;

      case "Story":
      if (name === "dayheader") {
        name = "date";
      } else if (name === "display") {
        name = "content";
      } else if (name === "historyview") {
        name = "history";
      }
      break;

      case "Topic":
      proto = "Tag";
      break;
    }
    (proto === "MemberMgr") && (proto = "Membership");
    return {
      prototype: proto,
      name: name
    };
  }

  var convert2subskins = function(proto, dir) {
    res.push();
    for (let fname of list(dir)) {
      var file = new helma.File(dir, fname);
      var name = fname.split(".")[0], skin;
      if (skin = rename(proto, name)) {
        res.writeln("<% #" + skin.name + " %>");
        var source = clean(readText(file));
        if (skin.prototype === "Site" && skin.name === "stylesheet") {
          source = source.replace(/(\.calHead)/g,
              "table.calendar thead, $1");
          source = source.replace(/(\.calDay)/g,
              "table.calendar th, table.calendar tbody td.day, $1");
          source = source.replace(/(\.calSelDay)/g,
              "table.calendar tbody td.selected, $1");
          source = source.replace(/(\.calFoot)/g,
              "table.calendar tfoot td, $1");
        }
        res.writeln(source);
      }
    }
    var str = res.pop();
    if (!str) {
      return;
    }
    var target = new java.io.File(fpath, skin.prototype);
    target.mkdirs();
    target = new helma.File(target, skin.prototype + ".skin");
    target.open({append: true});
    target.write(str);
    target.close();
  }

  var convertImage = function(image) {
    var result = new HopObject;
    result.name = image.alias;
    result.width = image.width;
    result.height = image.height;
    result.created = image.exporttime;
    result.modified = image.exporttime;
    result.description = image.alltext;
    // HopObjects only store real strings: Rhino represents concatenated ones
    // differently, and they would be missing in the resulting XML
    result.fileName = String(image.alias + "." + image.fileext);
    result.contentType = String("image/" + image.fileext);
    result.contentLength = inventory[result.fileName].getLength();
    if (image.thumbnail) {
      result.thumbnailName = String(
        image.thumbnail.filename + "." + image.fileext
      );
      result.thumbnailWidth = image.thumbnail.width;
      result.thumbnailHeight = image.thumbnail.height;
    }
    return result;
  }

  var dir = new helma.File(fpath, "images");
  for (let fname of list(dir)) {
    var file = new helma.File(dir, fname);
    file.move(new helma.File(fpath, fname));
  }

  var inventory = new function() {
    var dir = new helma.File(fpath);
    var result = {};
    for (let fname of list(dir)) {
      var file = new helma.File(dir, fname);
      if (!file.isDirectory()) {
        result[fname] = file;
      }
    }
    return result;
  }

  var xml = Xml.readFromString(
    readText(new helma.File(fpath, "preferences.xml"))
  );
  var preferences = values(xml.preferences);
  var file = new helma.File(fpath, "Site");
  file.makeDirectory();
  file = new helma.File(file, "Site.skin");
  file.open();
  res.push();
  res.writeln("<% #values %>");
  res.write(preferences);
  file.write(res.pop());
  file.close();

  dir = new helma.File(fpath, "skins");

  var skin;
  for (let fname of list(dir)) {
    file = new helma.File(dir, fname);
    skin = convert2subskins(fname, file);
  }

  var data = new HopObject;
  data.images = new HopObject;

  var dir = new helma.File(fpath, "imagedata");
  for (let fname of list(dir)) {
    if (fname.endsWith(".xml")) {
      file = new helma.File(dir, fname);
      data.images.add(convertImage(Xml.readFromString(readText(file))));
    }
  }

  data.version = "1.2-compatible";
  data.origin = "Antville 1.2 Layout Converter";
  data.originated = new Date;
  data.originator = session.user.name;
  Xml.write(data, new helma.File(fpath, "data.xml"));

  (new helma.File(fpath, "preferences.xml")).remove();
  (new helma.File(fpath, "imagedata")).removeDirectory();
  (new helma.File(fpath, "skins")).removeDirectory();
  return;
}
