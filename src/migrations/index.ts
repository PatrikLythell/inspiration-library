import * as migration_20261123_105517_initial from './20261123_105517_initial';
import * as migration_20261123_142818_boards_and_uploads from './20261123_142818_boards_and_uploads';
import * as migration_20261124_085816_lean_storage from './20261124_085816_lean_storage';
import * as migration_20261203_100000_bpando_source from './20261203_100000_bpando_source';
import * as migration_20261203_125241_campaigns from './20261203_125241_campaigns';
import * as migration_20261204_135001_campaign_boards from './20261204_135001_campaign_boards';
import * as migration_20261208_083757_campaigns_guldagget_source from './20261208_083757_campaigns_guldagget_source';
import * as migration_20261208_124457_user_roles from './20261208_124457_user_roles';
import * as migration_20261208_131500_campaigns_also_at from './20261208_131500_campaigns_also_at';
import * as migration_20261215_100000_museumdepartment_source from './20261215_100000_museumdepartment_source';
import * as migration_20261215_110000_campaigns_contentawards_source from './20261215_110000_campaigns_contentawards_source';

export const migrations = [
  {
    up: migration_20261123_105517_initial.up,
    down: migration_20261123_105517_initial.down,
    name: '20261123_105517_initial',
  },
  {
    up: migration_20261123_142818_boards_and_uploads.up,
    down: migration_20261123_142818_boards_and_uploads.down,
    name: '20261123_142818_boards_and_uploads',
  },
  {
    up: migration_20261124_085816_lean_storage.up,
    down: migration_20261124_085816_lean_storage.down,
    name: '20261124_085816_lean_storage',
  },
  {
    up: migration_20261203_100000_bpando_source.up,
    down: migration_20261203_100000_bpando_source.down,
    name: '20261203_100000_bpando_source',
  },
  {
    up: migration_20261203_125241_campaigns.up,
    down: migration_20261203_125241_campaigns.down,
    name: '20261203_125241_campaigns',
  },
  {
    up: migration_20261204_135001_campaign_boards.up,
    down: migration_20261204_135001_campaign_boards.down,
    name: '20261204_135001_campaign_boards',
  },
  {
    up: migration_20261208_083757_campaigns_guldagget_source.up,
    down: migration_20261208_083757_campaigns_guldagget_source.down,
    name: '20261208_083757_campaigns_guldagget_source',
  },
  {
    up: migration_20261208_124457_user_roles.up,
    down: migration_20261208_124457_user_roles.down,
    name: '20261208_124457_user_roles'
  },
  {
    up: migration_20261208_131500_campaigns_also_at.up,
    down: migration_20261208_131500_campaigns_also_at.down,
    name: '20261208_131500_campaigns_also_at'
  },
  {
    up: migration_20261215_100000_museumdepartment_source.up,
    down: migration_20261215_100000_museumdepartment_source.down,
    name: '20261215_100000_museumdepartment_source'
  },
  {
    up: migration_20261215_110000_campaigns_contentawards_source.up,
    down: migration_20261215_110000_campaigns_contentawards_source.down,
    name: '20261215_110000_campaigns_contentawards_source'
  },
];
