// No incoming or test binary is authorized for production. A release must have
// passed the ST-LINK readback test and be tied to the exact product and board.
export type StationRelease={versionId:string,sha256:string,productId:string,deviceModel:string,board:string,protocol?:'HN-SWD-1'|'HN-SWD-2'};
import approved from './board-station-approved.json';
import lab from './board-station-lab.json';
export const labReleases:readonly StationRelease[]=lab;
export const testedReleases:readonly StationRelease[]=approved;
export const stationProtocol='HN-SWD-2';
export {matchesBoard} from './board-match';
