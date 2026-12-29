import { SITE_ZIP_MAX_MB } from '../../../lib/siteZip'

export const folderOf = (village) => `${village.code}_${village.name ?? ''}`

/** Every error UEP can show: what it says, and what the contractor does. */
export const ERRORS = [
  ['ICT folder missing', 'Put the village folders inside a folder named ICT, inside the site folder. Zip the site folder again.'],
  ['ZIP cannot be opened', 'Zip the site folder again with Windows "Compressed (zipped) folder". Do not use a password.'],
  ['RAR cannot be opened', 'Make the RAR again as one file, without a password. Or send a ZIP.'],
  ['RAR is too large when opened', 'Remove files that are not Log file, KML or Report. If it is still too big, ask your coordinator.'],
  [`ZIP larger than ${SITE_ZIP_MAX_MB} MB`, 'Remove files that are not Log file, KML or Report. If it is still too big, ask your coordinator.'],
  ['Wrong folder name', 'Rename the village folder to village ID, underscore, village name, for example 252123_HosseinAbad. Then upload the site ZIP again.'],
  ['Log file, KML or Report folder missing', 'Add the folder with its files inside that village folder. Then upload the site ZIP again.'],
  ['Excel report missing', "Put the regulator's Excel report in Report, named villageID_villageName or siteID_villageID_villageName. Then upload the site ZIP again."],
  ['A KPI failed', 'Repeat the drive test for that village, then upload the site ZIP again.'],
  ['Connection lost', 'Check the VPN, then press Continue upload. It goes on from where it stopped.'],
]
