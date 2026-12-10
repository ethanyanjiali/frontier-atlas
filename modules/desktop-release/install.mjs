// Compatibility entry point: local and release installs use one bundle-copy contract.
import {copyAppBundle} from '../desktop/app-bundle.mjs';
export const copyAppContents=copyAppBundle;
