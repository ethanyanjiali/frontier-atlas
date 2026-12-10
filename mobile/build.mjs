import './build-web.mjs';
import {spawnSync} from 'node:child_process';
const result=spawnSync('/Applications/Xcode.app/Contents/Developer/usr/bin/xcodebuild',['-project','mobile/AtlasReader.xcodeproj','-scheme','AtlasReader','-sdk','iphonesimulator','-configuration','Debug','-derivedDataPath','mobile/.build','CODE_SIGNING_ALLOWED=NO','build'],{cwd:new URL('..',import.meta.url),stdio:'inherit'});process.exitCode=result.status??1;
