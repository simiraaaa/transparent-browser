const fs = require('node:fs');
const path = require('node:path');
const { LICENSE_FILES } = require('../license-files');

// electron-builder は、electronDist の指定などの条件によって Electron の表記を黙って落とすことがある。
module.exports = ({ appOutDir, packager }) => {
  const resources = path.join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents', 'Resources');
  const missing = LICENSE_FILES
    .map(({ file }) => file)
    .filter((file) => !(fs.statSync(path.join(resources, file), { throwIfNoEntry: false })?.size > 0));
  if (missing.length > 0) {
    throw new Error(`ライセンス表記がアプリに無いか、中身が空: ${missing.join(', ')}`);
  }
};
