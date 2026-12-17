/**
 * ============================================================================
 * FSLS STUDIO LDB — STANDALONE DROP-IN 3D AIRCRAFT & LIVERY ENGINE
 * Target App: FSLS TRACK (CesiumJS / Three.js / WebGL / glTF-GLB)
 * ============================================================================
 *
 * HOW TO INTEGRATE INTO FSLS TRACK (Drop-In Guide for Developers & AI):
 * ----------------------------------------------------------------------------
 * 1. Include this file in your HTML:
 *      <script src="fsls_studio_ldb_engine.js"></script>
 *    (or paste this script directly inside a <script> tag).
 *
 * 2. Initialize once on app startup:
 *      await window.FslsStudioLdb.init();
 *
 * 3. Resolve ANY live flight by callsign, IATA (WS/AC/PD), ICAO (WJA/ACA/POE),
 *    and ADS-B aircraft typecode (B38M, DH8D, B789, A20N, BCS3, E295, etc.):
 *      const model = await window.FslsStudioLdb.getModelGlb({
 *        callsign: 'WJA142',   // or airline: 'WS' or 'WJA'
 *        typecode: 'B38M'      // optional ICAO typecode or family ('B737-MAX')
 *      });
 *      // Returns: { url, blob, airline, fam, variantKey, label, source,
 *      //            headingOffsetDeg, lightAnchors, animStats, meshStats }
 *
 * 4. Load `model.url` directly into Cesium.Model.fromGltfAsync({ url: model.url })
 *    or call the built-in helper:
 *      const cesiumModel = await window.FslsStudioLdb.createCesiumModel(viewer, {
 *        callsign: 'WS142',
 *        typecode: 'B38M',
 *        lat: 51.1215, lon: -114.0076, altM: 1200, headingDeg: 270
 *      });
 *
 * 5. Lookup / Hookup Utilities:
 *      FslsStudioLdb.resolveAirline('WS')        // -> WestJet { icao:'WJA', iata:'WS', ... }
 *      FslsStudioLdb.resolveAirline('WJA102')    // -> WestJet { icao:'WJA', iata:'WS', ... }
 *      FslsStudioLdb.resolveTypecode('B38M')     // -> { fam:'B737-MAX', variantKey:'737-MAX-8' }
 *      FslsStudioLdb.findLiveries({ airline: 'WS', typecode: 'B38M' })
 *      FslsStudioLdb.listModelsByAirline('AC')   // -> All indexed Air Canada liveries
 *      FslsStudioLdb.getCatalog()                // -> Full array of all indexed liveries (each tagged with airlineIcao & airlineIata)
 * ============================================================================
 */
(function (global) {
  'use strict';

  // =========================================================================
  // 1. CONFIGURATION, CACHES & CONSTANTS
  // =========================================================================
  const INDEX_CACHE_KEY = 'fsls_studio_ldb_track_engine_v40';
  const INDEX_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
  const FGDATA_PROJECT = 'flightgear%2Ffgdata';
  const FGDATA_REF = 'next';
  const DEFAULT_LDB_URL = 'https://fsls-ldb-default-rtdb.firebaseio.com';
  const MAX_COMPILED_GLB_CACHE = 40;
  const MAX_BINARY_CACHE_BYTES = 160 * 1024 * 1024;
  const FETCH_TIMEOUT_MS = 12000;

  const AIRFRAME_FAMILIES = [
    'B737-MAX', 'B737', 'A320', 'B787', 'B777', 'A350', 'A330/340',
    'B747', 'B767', 'B757', 'A380', 'MD-11', 'MD-80', 'E-JET', 'DASH-8', 'A220', 'CRJ/ATR'
  ];

  // =========================================================================
  // 2. GLOBAL AIRLINE HOOKUP DIRECTORY (ICAO + IATA + CALLSIGN + BRANDING)
  //    Every livery in the catalog is automatically tagged with `airlineIcao`
  //    and `airlineIata` (e.g. WestJet -> WJA / WS, Air Canada -> ACA / AC).
  // =========================================================================
  const AIRLINES = [
    // Canada & North America
    { icao: 'WJA', iata: 'WS', name: 'WestJet',               defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B787', 'B737', 'DASH-8'], hub: 'CYYC', reg: 'C-GUDH', primary: '#00A19C', secondary: '#003057', accent: '#64CCC9', tokens: ['westjet', 'west jet', 'wja', 'ws', 'encore', 'westjet_encore'] },
    { icao: 'WEN', iata: 'WR', name: 'WestJet Encore',        defaultFam: 'DASH-8',   operatedFams: ['DASH-8'], hub: 'CYYC', reg: 'C-FKWE', primary: '#00A19C', secondary: '#003057', accent: '#64CCC9', tokens: ['westjet encore', 'encore', 'wen', 'westjet'] },
    { icao: 'ACA', iata: 'AC', name: 'Air Canada',            defaultFam: 'B787',     operatedFams: ['B787', 'B737-MAX', 'A220', 'B777', 'A320', 'A330/340', 'E-JET', 'DASH-8'], hub: 'CYYZ', reg: 'C-FSCD', primary: '#D81E05', secondary: '#111827', accent: '#F87171', tokens: ['air canada', 'aircanada', 'aca', 'ac', 'rouge'] },
    { icao: 'JZA', iata: 'QK', name: 'Air Canada Express',    defaultFam: 'DASH-8',   operatedFams: ['DASH-8', 'CRJ/ATR', 'E-JET'], hub: 'CYYZ', reg: 'C-GJZV', primary: '#D81E05', secondary: '#111827', accent: '#F87171', tokens: ['jazz', 'air canada express', 'jza', 'air canada'] },
    { icao: 'POE', iata: 'PD', name: 'Porter Airlines',       defaultFam: 'DASH-8',   operatedFams: ['DASH-8', 'E-JET'], hub: 'CYTZ', reg: 'C-GLQD', primary: '#0C1D36', secondary: '#1E3A5F', accent: '#E2E8F0', tokens: ['porter', 'porter airlines', 'poe', 'pd', 'ptr', 'porter_air', 'porter-air'] },
    { icao: 'TSC', iata: 'TS', name: 'Air Transat',           defaultFam: 'A330/340', operatedFams: ['A330/340', 'A320'], hub: 'CYUL', reg: 'C-GOIH', primary: '#0055A5', secondary: '#00A9E0', accent: '#38BDF8', tokens: ['air transat', 'transat', 'tsc'] },
    { icao: 'FLE', iata: 'F8', name: 'Flair Airlines',        defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B737'], hub: 'CYEG', reg: 'C-FLKC', primary: '#84CC16', secondary: '#1E293B', accent: '#A3E635', tokens: ['flair', 'flair airlines', 'fle'] },
    { icao: 'SWG', iata: 'WG', name: 'Sunwing Airlines',      defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B737'], hub: 'CYYZ', reg: 'C-FYBG', primary: '#F97316', secondary: '#1E293B', accent: '#FB923C', tokens: ['sunwing', 'swg'] },
    { icao: 'AKT', iata: '5T', name: 'Canadian North',        defaultFam: 'B737',     operatedFams: ['B737', 'CRJ/ATR', 'DASH-8'], hub: 'CYOW', reg: 'C-GPNL', primary: '#0284C7', secondary: '#0F172A', accent: '#38BDF8', tokens: ['canadian north', 'akt', 'mpe'] },
    { icao: 'UAL', iata: 'UA', name: 'United Airlines',       defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B737', 'B787', 'B777', 'A320', 'B757', 'B767'], hub: 'KORD', reg: 'N27501', primary: '#005DAA', secondary: '#0A2240', accent: '#38BDF8', tokens: ['united', 'united airlines', 'ual', 'ua'] },
    { icao: 'DAL', iata: 'DL', name: 'Delta Air Lines',       defaultFam: 'A320',     operatedFams: ['A320', 'B737', 'B757', 'B767', 'B777', 'A330/340', 'A350', 'A220'], hub: 'KATL', reg: 'N385DN', primary: '#003366', secondary: '#C8102E', accent: '#EF4444', tokens: ['delta', 'delta air lines', 'dal', 'dl'] },
    { icao: 'AAL', iata: 'AA', name: 'American Airlines',     defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B737', 'A320', 'B777', 'B787'], hub: 'KDFW', reg: 'N312PH', primary: '#0078D2', secondary: '#B61A2B', accent: '#94A3B8', tokens: ['american', 'american airlines', 'aal', 'aa'] },
    { icao: 'SWA', iata: 'WN', name: 'Southwest Airlines',    defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B737'], hub: 'KDEN', reg: 'N8714Q', primary: '#304CB2', secondary: '#FFBF27', accent: '#E63946', tokens: ['southwest', 'southwest airlines', 'swa', 'wn'] },
    { icao: 'ASA', iata: 'AS', name: 'Alaska Airlines',       defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B737', 'E-JET'], hub: 'KSEA', reg: 'N917AK', primary: '#01426A', secondary: '#00A98F', accent: '#38BDF8', tokens: ['alaska', 'alaska airlines', 'asa', 'as'] },
    { icao: 'JBU', iata: 'B6', name: 'JetBlue',               defaultFam: 'A320',     operatedFams: ['A320', 'A220', 'E-JET'], hub: 'KJFK', reg: 'N963JB', primary: '#003876', secondary: '#0099D8', accent: '#38BDF8', tokens: ['jetblue', 'jet blue', 'jbu', 'b6'] },
    { icao: 'FFT', iata: 'F9', name: 'Frontier Airlines',     defaultFam: 'A320',     operatedFams: ['A320'], hub: 'KDEN', reg: 'N364FR', primary: '#006847', secondary: '#8CC63F', accent: '#A3E635', tokens: ['frontier', 'fft', 'f9'] },
    { icao: 'NKS', iata: 'NK', name: 'Spirit Airlines',       defaultFam: 'A320',     operatedFams: ['A320'], hub: 'KFLL', reg: 'N692NK', primary: '#FFE600', secondary: '#111827', accent: '#FACC15', tokens: ['spirit', 'nks', 'nk'] },
    { icao: 'HAL', iata: 'HA', name: 'Hawaiian Airlines',     defaultFam: 'A330/340', operatedFams: ['A330/340', 'B787', 'A320'], hub: 'PHNL', reg: 'N380HA', primary: '#4B0082', secondary: '#D91A6B', accent: '#F472B6', tokens: ['hawaiian', 'hal', 'ha'] },
    { icao: 'AAY', iata: 'G4', name: 'Allegiant Air',         defaultFam: 'A320',     operatedFams: ['A320', 'B737-MAX'], hub: 'KLAS', reg: 'N219NV', primary: '#005696', secondary: '#F7941D', accent: '#FBBF24', tokens: ['allegiant', 'aay', 'g4'] },
    { icao: 'SCX', iata: 'SY', name: 'Sun Country Airlines',  defaultFam: 'B737',     operatedFams: ['B737'], hub: 'KMSP', reg: 'N821SY', primary: '#003366', secondary: '#F59E0B', accent: '#FBBF24', tokens: ['sun country', 'suncountry', 'scx', 'sy'] },
    { icao: 'SKW', iata: 'OO', name: 'SkyWest Airlines',      defaultFam: 'CRJ/ATR',  operatedFams: ['CRJ/ATR', 'E-JET'], hub: 'KSLC', reg: 'N123SY', primary: '#003865', secondary: '#0072CE', accent: '#38BDF8', tokens: ['skywest', 'skw'] },
    { icao: 'QXE', iata: 'QX', name: 'Horizon Air',           defaultFam: 'E-JET',    operatedFams: ['E-JET', 'DASH-8'], hub: 'KSEA', reg: 'N620QX', primary: '#01426A', secondary: '#00A98F', accent: '#38BDF8', tokens: ['horizon', 'qxe'] },

    // Europe
    { icao: 'BAW', iata: 'BA', name: 'British Airways',       defaultFam: 'A350',     operatedFams: ['A350', 'B787', 'B777', 'A380', 'A320'], hub: 'EGLL', reg: 'G-XWBA', primary: '#075AAA', secondary: '#EB172B', accent: '#60A5FA', tokens: ['british airways', 'british', 'baw', 'ba'] },
    { icao: 'AFR', iata: 'AF', name: 'Air France',            defaultFam: 'A350',     operatedFams: ['A350', 'B787', 'B777', 'A320', 'A220'], hub: 'LFPG', reg: 'F-HTYA', primary: '#002157', secondary: '#E11931', accent: '#3B82F6', tokens: ['air france', 'airfrance', 'afr', 'af'] },
    { icao: 'DLH', iata: 'LH', name: 'Lufthansa',             defaultFam: 'A350',     operatedFams: ['A350', 'B787', 'B747', 'A330/340', 'A320', 'A380'], hub: 'EDDF', reg: 'D-AIXA', primary: '#05164D', secondary: '#F9B612', accent: '#38BDF8', tokens: ['lufthansa', 'dlh', 'lh'] },
    { icao: 'KLM', iata: 'KL', name: 'KLM Royal Dutch',       defaultFam: 'B787',     operatedFams: ['B787', 'B777', 'A330/340', 'B737', 'E-JET'], hub: 'EHAM', reg: 'PH-BHA', primary: '#00A1DE', secondary: '#003163', accent: '#7DD3FC', tokens: ['klm', 'royal dutch', 'klm royal dutch', 'kl'] },
    { icao: 'IBE', iata: 'IB', name: 'Iberia',                defaultFam: 'A350',     operatedFams: ['A350', 'A330/340', 'A320'], hub: 'LEMD', reg: 'EC-NBE', primary: '#D71920', secondary: '#F59E0B', accent: '#FBBF24', tokens: ['iberia', 'ibe', 'ib'] },
    { icao: 'SWR', iata: 'LX', name: 'SWISS',                 defaultFam: 'A220',     operatedFams: ['A220', 'A320', 'A330/340', 'B777', 'E-JET'], hub: 'LSZH', reg: 'HB-JCA', primary: '#E30613', secondary: '#1E293B', accent: '#F87171', tokens: ['swiss', 'switzerland', 'swr', 'lx'] },
    { icao: 'AUA', iata: 'OS', name: 'Austrian Airlines',     defaultFam: 'B787',     operatedFams: ['B787', 'B777', 'A320', 'E-JET'], hub: 'LOWW', reg: 'OE-LPA', primary: '#E2001A', secondary: '#1E293B', accent: '#FB7185', tokens: ['austrian', 'aua', 'os'] },
    { icao: 'THY', iata: 'TK', name: 'Turkish Airlines',      defaultFam: 'B787',     operatedFams: ['B787', 'A350', 'B777', 'A330/340', 'B737-MAX', 'B737', 'A320'], hub: 'LTFM', reg: 'TC-JLA', primary: '#C8102E', secondary: '#1E293B', accent: '#FB7185', tokens: ['turkish', 'turkish airlines', 'thy', 'tk'] },
    { icao: 'TAP', iata: 'TP', name: 'TAP Air Portugal',      defaultFam: 'A320',     operatedFams: ['A320', 'A330/340'], hub: 'LPPT', reg: 'CS-TNV', primary: '#009639', secondary: '#DA291C', accent: '#4ADE80', tokens: ['tap', 'portugal', 'tap air portugal', 'tp'] },
    { icao: 'FIN', iata: 'AY', name: 'Finnair',               defaultFam: 'A350',     operatedFams: ['A350', 'A330/340', 'A320', 'E-JET'], hub: 'EFHK', reg: 'OH-LWA', primary: '#0B1560', secondary: '#2563EB', accent: '#60A5FA', tokens: ['finnair', 'fin', 'ay'] },
    { icao: 'SAS', iata: 'SK', name: 'Scandinavian (SAS)',    defaultFam: 'A320',     operatedFams: ['A320', 'A350', 'E-JET', 'CRJ/ATR'], hub: 'EKCH', reg: 'SE-ROM', primary: '#000080', secondary: '#38BDF8', accent: '#7DD3FC', tokens: ['sas', 'scandinavian', 'sk'] },
    { icao: 'RYR', iata: 'FR', name: 'Ryanair',               defaultFam: 'B737',     operatedFams: ['B737', 'B737-MAX'], hub: 'EIDW', reg: 'EI-DCL', primary: '#073590', secondary: '#F1C933', accent: '#FACC15', tokens: ['ryanair', 'ryr', 'fr'] },
    { icao: 'EZY', iata: 'U2', name: 'easyJet',               defaultFam: 'A320',     operatedFams: ['A320'], hub: 'EGKK', reg: 'G-EZTA', primary: '#FF6600', secondary: '#1E293B', accent: '#FB923C', tokens: ['easyjet', 'ezy', 'u2'] },
    { icao: 'VIR', iata: 'VS', name: 'Virgin Atlantic',       defaultFam: 'A350',     operatedFams: ['A350', 'B787', 'A330/340'], hub: 'EGLL', reg: 'G-VLUX', primary: '#E10A0A', secondary: '#4C1D95', accent: '#F43F5E', tokens: ['virgin atlantic', 'virgin', 'vir', 'vs'] },
    { icao: 'EIN', iata: 'EI', name: 'Aer Lingus',            defaultFam: 'A330/340', operatedFams: ['A330/340', 'A320'], hub: 'EIDW', reg: 'EI-DUO', primary: '#006272', secondary: '#00A859', accent: '#34D399', tokens: ['aer lingus', 'aerlingus', 'ein', 'ei'] },
    { icao: 'NAX', iata: 'DY', name: 'Norwegian',             defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B737', 'B787'], hub: 'ENGM', reg: 'SE-RTC', primary: '#D81939', secondary: '#003D50', accent: '#FB7185', tokens: ['norwegian', 'nax', 'dy'] },
    { icao: 'VLG', iata: 'VY', name: 'Vueling',               defaultFam: 'A320',     operatedFams: ['A320'], hub: 'LEBL', reg: 'EC-MOG', primary: '#FFCC00', secondary: '#333333', accent: '#FACC15', tokens: ['vueling', 'vlg', 'vy'] },
    { icao: 'WZZ', iata: 'W6', name: 'Wizz Air',              defaultFam: 'A320',     operatedFams: ['A320'], hub: 'LHBP', reg: 'HA-LXA', primary: '#C6007E', secondary: '#06038D', accent: '#EC4899', tokens: ['wizz', 'wizz air', 'wizzair', 'wzz', 'w6'] },
    { icao: 'EWG', iata: 'EW', name: 'Eurowings',             defaultFam: 'A320',     operatedFams: ['A320', 'B737'], hub: 'EDDL', reg: 'D-AEWM', primary: '#A50050', secondary: '#004E6C', accent: '#F472B6', tokens: ['eurowings', 'ewg', 'ew'] },
    { icao: 'CFG', iata: 'DE', name: 'Condor',                defaultFam: 'A330/340', operatedFams: ['A330/340', 'A320', 'B757', 'B767'], hub: 'EDDF', reg: 'D-ANRA', primary: '#F59E0B', secondary: '#0F172A', accent: '#FBBF24', tokens: ['condor', 'cfg', 'de'] },
    { icao: 'LOT', iata: 'LO', name: 'LOT Polish Airlines',   defaultFam: 'B787',     operatedFams: ['B787', 'B737-MAX', 'B737', 'E-JET'], hub: 'EPWA', reg: 'SP-LRA', primary: '#002F6C', secondary: '#E31837', accent: '#60A5FA', tokens: ['lot', 'lot polish', 'polish', 'lo'] },
    { icao: 'ITY', iata: 'AZ', name: 'ITA Airways',           defaultFam: 'A350',     operatedFams: ['A350', 'A330/340', 'A320', 'A220'], hub: 'LIRF', reg: 'EI-IFB', primary: '#00338D', secondary: '#009246', accent: '#38BDF8', tokens: ['ita airways', 'alitalia', 'ity', 'aza', 'az'] },
    { icao: 'BEL', iata: 'SN', name: 'Brussels Airlines',     defaultFam: 'A320',     operatedFams: ['A320', 'A330/340'], hub: 'EBBR', reg: 'OO-SNA', primary: '#003087', secondary: '#E4002B', accent: '#60A5FA', tokens: ['brussels', 'bel', 'sn'] },
    { icao: 'AEE', iata: 'A3', name: 'Aegean Airlines',       defaultFam: 'A320',     operatedFams: ['A320'], hub: 'LGAV', reg: 'SX-NEA', primary: '#00205B', secondary: '#0072CE', accent: '#38BDF8', tokens: ['aegean', 'aee', 'a3'] },
    { icao: 'ICE', iata: 'FI', name: 'Icelandair',            defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B757', 'B767', 'DASH-8'], hub: 'BIKF', reg: 'TF-ICE', primary: '#00205B', secondary: '#FFB81C', accent: '#38BDF8', tokens: ['icelandair', 'ice', 'fi'] },

    // Middle East & Africa
    { icao: 'UAE', iata: 'EK', name: 'Emirates',              defaultFam: 'A380',     operatedFams: ['A380', 'B777', 'A350'], hub: 'OMDB', reg: 'A6-EOV', primary: '#D71921', secondary: '#1E293B', accent: '#C59B27', tokens: ['emirates', 'uae', 'ek'] },
    { icao: 'QTR', iata: 'QR', name: 'Qatar Airways',         defaultFam: 'A350',     operatedFams: ['A350', 'B787', 'B777', 'A380', 'A320'], hub: 'OTHH', reg: 'A7-AMH', primary: '#5C0632', secondary: '#3B0320', accent: '#D4AF37', tokens: ['qatar', 'qatar airways', 'qtr', 'qr'] },
    { icao: 'ETD', iata: 'EY', name: 'Etihad Airways',        defaultFam: 'B787',     operatedFams: ['B787', 'A350', 'A380', 'B777', 'A320'], hub: 'OMAA', reg: 'A6-BLA', primary: '#BD8B13', secondary: '#3A2312', accent: '#FBBF24', tokens: ['etihad', 'etd', 'ey'] },
    { icao: 'SVA', iata: 'SV', name: 'Saudia',                defaultFam: 'B787',     operatedFams: ['B787', 'B777', 'A330/340', 'A320'], hub: 'OEJN', reg: 'HZ-AR11', primary: '#006C35', secondary: '#C59B27', accent: '#34D399', tokens: ['saudia', 'saudi', 'sva', 'sv'] },
    { icao: 'ELY', iata: 'LY', name: 'EL AL',                 defaultFam: 'B787',     operatedFams: ['B787', 'B777', 'B737'], hub: 'LLBG', reg: '4X-EDA', primary: '#0038A8', secondary: '#60A5FA', accent: '#93C5FD', tokens: ['el al', 'elal', 'ely', 'ly'] },
    { icao: 'SAA', iata: 'SA', name: 'South African',         defaultFam: 'A320',     operatedFams: ['A320', 'A330/340'], hub: 'FAOR', reg: 'ZS-SZN', primary: '#002395', secondary: '#FFB81C', accent: '#FBBF24', tokens: ['south african', 'saa', 'sa'] },
    { icao: 'ETH', iata: 'ET', name: 'Ethiopian Airlines',    defaultFam: 'B787',     operatedFams: ['B787', 'A350', 'B777', 'B737-MAX', 'B737', 'DASH-8'], hub: 'HAAB', reg: 'ET-AOQ', primary: '#00843D', secondary: '#FCDD09', accent: '#DA121A', tokens: ['ethiopian', 'ethiopian airlines', 'eth', 'et'] },
    { icao: 'MSR', iata: 'MS', name: 'EgyptAir',              defaultFam: 'B787',     operatedFams: ['B787', 'B777', 'A330/340', 'B737', 'A320'], hub: 'HECA', reg: 'SU-GEW', primary: '#002664', secondary: '#0072CE', accent: '#60A5FA', tokens: ['egyptair', 'egypt air', 'msr', 'ms'] },
    { icao: 'RAM', iata: 'AT', name: 'Royal Air Maroc',       defaultFam: 'B787',     operatedFams: ['B787', 'B737-MAX', 'B737', 'E-JET'], hub: 'GMMN', reg: 'CN-RGB', primary: '#C1272D', secondary: '#006233', accent: '#F87171', tokens: ['royal air maroc', 'ram', 'at'] },
    { icao: 'KQA', iata: 'KQ', name: 'Kenya Airways',         defaultFam: 'B787',     operatedFams: ['B787', 'B737', 'E-JET'], hub: 'HKJK', reg: '5Y-KZA', primary: '#D52B1E', secondary: '#111827', accent: '#F87171', tokens: ['kenya airways', 'kenya', 'kqa', 'kq'] },

    // Asia & Oceania
    { icao: 'JAL', iata: 'JL', name: 'Japan Airlines',        defaultFam: 'A350',     operatedFams: ['A350', 'B787', 'B777', 'B767', 'B737'], hub: 'RJTT', reg: 'JA01XJ', primary: '#C8102E', secondary: '#111827', accent: '#FB7185', tokens: ['japan airlines', 'jal', 'japan', 'jl'] },
    { icao: 'ANA', iata: 'NH', name: 'All Nippon Airways',    defaultFam: 'B787',     operatedFams: ['B787', 'B777', 'A380', 'A320', 'B737'], hub: 'RJTT', reg: 'JA873A', primary: '#13448F', secondary: '#00A0E9', accent: '#38BDF8', tokens: ['ana', 'all nippon', 'nippon', 'nh'] },
    { icao: 'KAL', iata: 'KE', name: 'Korean Air',            defaultFam: 'B787',     operatedFams: ['B787', 'B777', 'A330/340', 'A320', 'B737', 'B747', 'A380'], hub: 'RKSI', reg: 'HL8081', primary: '#00256C', secondary: '#73C2FB', accent: '#93C5FD', tokens: ['korean air', 'korean', 'kal', 'ke'] },
    { icao: 'AAR', iata: 'OZ', name: 'Asiana Airlines',       defaultFam: 'A350',     operatedFams: ['A350', 'A380', 'B777', 'A330/340', 'A320'], hub: 'RKSI', reg: 'HL8078', primary: '#D60812', secondary: '#0072CE', accent: '#FBBF24', tokens: ['asiana', 'aar', 'oz'] },
    { icao: 'SIA', iata: 'SQ', name: 'Singapore Airlines',    defaultFam: 'A350',     operatedFams: ['A350', 'B787', 'B777', 'A380', 'B737-MAX'], hub: 'WSSS', reg: '9V-SMF', primary: '#002B5C', secondary: '#C59B27', accent: '#EAB308', tokens: ['singapore', 'singapore airlines', 'sia', 'sq'] },
    { icao: 'CPA', iata: 'CX', name: 'Cathay Pacific',        defaultFam: 'A350',     operatedFams: ['A350', 'B777', 'A330/340', 'A320', 'B747'], hub: 'VHHH', reg: 'B-LRA', primary: '#006564', secondary: '#0F172A', accent: '#2DD4BF', tokens: ['cathay', 'cathay pacific', 'cpa', 'cx'] },
    { icao: 'EVA', iata: 'BR', name: 'EVA Air',               defaultFam: 'B787',     operatedFams: ['B787', 'B777', 'A330/340', 'A320'], hub: 'RCTP', reg: 'B-17881', primary: '#007A33', secondary: '#F26522', accent: '#4ADE80', tokens: ['eva air', 'eva', 'br'] },
    { icao: 'CAL', iata: 'CI', name: 'China Airlines',        defaultFam: 'A350',     operatedFams: ['A350', 'B777', 'A330/340', 'A320', 'B747'], hub: 'RCTP', reg: 'B-18901', primary: '#003087', secondary: '#E31837', accent: '#F472B6', tokens: ['china airlines', 'cal', 'ci'] },
    { icao: 'CCA', iata: 'CA', name: 'Air China',             defaultFam: 'A350',     operatedFams: ['A350', 'B787', 'B777', 'B747', 'A330/340', 'A320', 'B737'], hub: 'ZBAA', reg: 'B-1086', primary: '#E31837', secondary: '#1E293B', accent: '#FB7185', tokens: ['air china', 'airchina', 'cca', 'ca'] },
    { icao: 'CES', iata: 'MU', name: 'China Eastern',         defaultFam: 'A350',     operatedFams: ['A350', 'B787', 'B777', 'A330/340', 'A320', 'B737'], hub: 'ZSPD', reg: 'B-304D', primary: '#00338D', secondary: '#E31837', accent: '#60A5FA', tokens: ['china eastern', 'ces', 'mu'] },
    { icao: 'CSN', iata: 'CZ', name: 'China Southern',        defaultFam: 'B787',     operatedFams: ['B787', 'A350', 'B777', 'A380', 'A330/340', 'A320', 'B737'], hub: 'ZGGG', reg: 'B-2725', primary: '#008BCE', secondary: '#E31837', accent: '#38BDF8', tokens: ['china southern', 'csn', 'cz'] },
    { icao: 'THA', iata: 'TG', name: 'Thai Airways',          defaultFam: 'A350',     operatedFams: ['A350', 'B787', 'B777', 'A330/340', 'B747', 'A380'], hub: 'VTBS', reg: 'HS-THB', primary: '#4B1E78', secondary: '#E5A93C', accent: '#C084FC', tokens: ['thai', 'thai airways', 'tha', 'tg'] },
    { icao: 'MAS', iata: 'MH', name: 'Malaysia Airlines',     defaultFam: 'A350',     operatedFams: ['A350', 'A330/340', 'B737-MAX', 'B737'], hub: 'WMKK', reg: '9M-MAA', primary: '#002B5C', secondary: '#E31837', accent: '#60A5FA', tokens: ['malaysia', 'malaysia airlines', 'mas', 'mh'] },
    { icao: 'GIA', iata: 'GA', name: 'Garuda Indonesia',      defaultFam: 'A330/340', operatedFams: ['A330/340', 'B777', 'B737'], hub: 'WIII', reg: 'PK-GHA', primary: '#00629B', secondary: '#00A3E0', accent: '#38BDF8', tokens: ['garuda', 'gia', 'ga'] },
    { icao: 'AIC', iata: 'AI', name: 'Air India',             defaultFam: 'A350',     operatedFams: ['A350', 'B787', 'B777', 'A320', 'B737-MAX'], hub: 'VIDP', reg: 'VT-JRA', primary: '#DA291C', secondary: '#511C63', accent: '#F59E0B', tokens: ['air india', 'airindia', 'air-india', 'air_india', 'aic', 'ai'] },
    { icao: 'IGO', iata: '6E', name: 'IndiGo',                defaultFam: 'A320',     operatedFams: ['A320', 'CRJ/ATR'], hub: 'VIDP', reg: 'VT-IZC', primary: '#001B94', secondary: '#38BDF8', accent: '#60A5FA', tokens: ['indigo', 'igo', '6e'] },
    { icao: 'AXM', iata: 'AK', name: 'AirAsia',               defaultFam: 'A320',     operatedFams: ['A320', 'A330/340'], hub: 'WMKK', reg: '9M-AGB', primary: '#FF0000', secondary: '#111827', accent: '#F87171', tokens: ['airasia', 'air asia', 'axm', 'ak'] },
    { icao: 'QFA', iata: 'QF', name: 'Qantas',                defaultFam: 'B787',     operatedFams: ['B787', 'A380', 'A330/340', 'B737', 'DASH-8', 'A220'], hub: 'YSSY', reg: 'VH-ZNA', primary: '#EE0000', secondary: '#1E293B', accent: '#FB7185', tokens: ['qantas', 'qfa', 'qf'] },
    { icao: 'VOZ', iata: 'VA', name: 'Virgin Australia',      defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B737'], hub: 'YBBN', reg: 'VH-8IA', primary: '#D91A2A', secondary: '#4B1E78', accent: '#F43F5E', tokens: ['virgin australia', 'voz', 'va'] },
    { icao: 'ANZ', iata: 'NZ', name: 'Air New Zealand',       defaultFam: 'B787',     operatedFams: ['B787', 'B777', 'A320', 'CRJ/ATR', 'DASH-8'], hub: 'NZAA', reg: 'ZK-NZH', primary: '#0F172A', secondary: '#009FE3', accent: '#38BDF8', tokens: ['new zealand', 'air new zealand', 'anz', 'nz'] },

    // Latin America
    { icao: 'AMX', iata: 'AM', name: 'Aeroméxico',            defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B737', 'B787', 'E-JET'], hub: 'MMMX', reg: 'XA-MAM', primary: '#0B2343', secondary: '#1D4ED8', accent: '#60A5FA', tokens: ['aeromexico', 'aero mexico', 'amx', 'am'] },
    { icao: 'GLO', iata: 'G3', name: 'GOL Linhas Aéreas',     defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B737'], hub: 'SBGR', reg: 'PR-XMA', primary: '#FF6900', secondary: '#1E293B', accent: '#FB923C', tokens: ['gol', 'glo', 'g3'] },
    { icao: 'AZU', iata: 'AD', name: 'Azul Linhas Aéreas',    defaultFam: 'E-JET',    operatedFams: ['E-JET', 'A320', 'A330/340', 'CRJ/ATR'], hub: 'SBGR', reg: 'PR-AYV', primary: '#0055A4', secondary: '#00A859', accent: '#38BDF8', tokens: ['azul', 'azu', 'ad'] },
    { icao: 'LAN', iata: 'LA', name: 'LATAM Airlines',        defaultFam: 'B787',     operatedFams: ['B787', 'B767', 'B777', 'A320'], hub: 'SCEL', reg: 'CC-BGA', primary: '#1B1142', secondary: '#E91E63', accent: '#F472B6', tokens: ['latam', 'lan', 'tam', 'la'] },
    { icao: 'AVA', iata: 'AV', name: 'Avianca',               defaultFam: 'A320',     operatedFams: ['A320', 'B787'], hub: 'SKBO', reg: 'N758AV', primary: '#E31837', secondary: '#111827', accent: '#FB7185', tokens: ['avianca', 'ava', 'av'] },
    { icao: 'CMP', iata: 'CM', name: 'Copa Airlines',         defaultFam: 'B737-MAX', operatedFams: ['B737-MAX', 'B737'], hub: 'MPTO', reg: 'HP-1801CMP', primary: '#0033A0', secondary: '#6BA4B8', accent: '#7DD3FC', tokens: ['copa', 'cmp', 'cm'] },

    // Major Cargo Carriers
    { icao: 'FDX', iata: 'FX', name: 'FedEx Express',         defaultFam: 'MD-11',    operatedFams: ['MD-11', 'B777', 'B767', 'B757'], hub: 'KMEM', reg: 'N611FE', primary: '#4D148C', secondary: '#FF6600', accent: '#FB923C', tokens: ['fedex', 'fdx', 'fx'] },
    { icao: 'UPS', iata: '5X', name: 'UPS Airlines',          defaultFam: 'B747',     operatedFams: ['B747', 'MD-11', 'B767', 'B757'], hub: 'KSDF', reg: 'N605UP', primary: '#351C15', secondary: '#FFB500', accent: '#FBBF24', tokens: ['ups', '5x'] },
    { icao: 'DHK', iata: 'D0', name: 'DHL Air',               defaultFam: 'B767',     operatedFams: ['B767', 'B757', 'B777', 'A330/340'], hub: 'EDDP', reg: 'G-DHLE', primary: '#FFCC00', secondary: '#D40511', accent: '#FACC15', tokens: ['dhl', 'dhk', 'bcs', 'd0'] },
    { icao: 'CLX', iata: 'CV', name: 'Cargolux',              defaultFam: 'B747',     operatedFams: ['B747'], hub: 'ELLX', reg: 'LX-VCA', primary: '#003087', secondary: '#E31837', accent: '#60A5FA', tokens: ['cargolux', 'clx', 'cv'] },
    { icao: 'GTI', iata: '5Y', name: 'Atlas Air',             defaultFam: 'B747',     operatedFams: ['B747', 'B777', 'B767'], hub: 'KCVG', reg: 'N851GT', primary: '#002B5C', secondary: '#D4AF37', accent: '#60A5FA', tokens: ['atlas', 'atlas air', 'gti', '5y'] }
  ];

  // Fast O(1) lookup maps for ICAO (WJA), IATA (WS), and normalized names
  const AIRLINE_BY_ICAO = Object.create(null);
  const AIRLINE_BY_IATA = Object.create(null);
  const AIRLINE_BY_NAME = Object.create(null);
  AIRLINES.forEach(a => {
    AIRLINE_BY_ICAO[a.icao.toUpperCase()] = a;
    if (a.iata) AIRLINE_BY_IATA[a.iata.toUpperCase()] = a;
    AIRLINE_BY_NAME[a.name.toLowerCase()] = a;
  });

  // =========================================================================
  // 3. ICAO AIRCRAFT TYPECODE HOOKUP (ADS-B / FLIGHT PLAN -> FAM + VARIANT)
  // =========================================================================
  const ICAO_TYPECODE_MAP = {
    // Boeing 737 MAX
    B37M: { fam: 'B737-MAX', variantKey: '737-MAX-7' },
    B38M: { fam: 'B737-MAX', variantKey: '737-MAX-8' },
    B39M: { fam: 'B737-MAX', variantKey: '737-MAX-9' },
    B3XM: { fam: 'B737-MAX', variantKey: '737-MAX-10' },
    // Boeing 737 NG / Classic
    B736: { fam: 'B737', variantKey: '737-600' },
    B737: { fam: 'B737', variantKey: '737-700' },
    B738: { fam: 'B737', variantKey: '737-800' },
    B739: { fam: 'B737', variantKey: '737-900' },
    B733: { fam: 'B737', variantKey: '737-300' },
    B734: { fam: 'B737', variantKey: '737-400' },
    B735: { fam: 'B737', variantKey: '737-500' },
    // Boeing 787 Dreamliner
    B788: { fam: 'B787', variantKey: '787-8' },
    B789: { fam: 'B787', variantKey: '787-9' },
    B78X: { fam: 'B787', variantKey: '787-10' },
    // Boeing 777
    B772: { fam: 'B777', variantKey: '777-200' },
    B77L: { fam: 'B777', variantKey: '777-200' },
    B773: { fam: 'B777', variantKey: '777-300' },
    B77W: { fam: 'B777', variantKey: '777-300' },
    // Boeing 747 / 757 / 767
    B744: { fam: 'B747', variantKey: '747-400' },
    B748: { fam: 'B747', variantKey: '747-8' },
    B752: { fam: 'B757', variantKey: '757-200' },
    B753: { fam: 'B757', variantKey: '757-300' },
    B762: { fam: 'B767', variantKey: '767-200' },
    B763: { fam: 'B767', variantKey: '767-300' },
    B764: { fam: 'B767', variantKey: '767-400' },
    // Airbus A320 Family
    A318: { fam: 'A320', variantKey: 'A318' },
    A319: { fam: 'A320', variantKey: 'A319' },
    A19N: { fam: 'A320', variantKey: 'A319neo' },
    A320: { fam: 'A320', variantKey: 'A320-CFM' },
    A20N: { fam: 'A320', variantKey: 'A320neo-CFM' },
    A321: { fam: 'A320', variantKey: 'A321' },
    A21N: { fam: 'A320', variantKey: 'A321neo' },
    // Airbus A220 / CSeries
    BCS1: { fam: 'A220', variantKey: 'A220-100' },
    BCS3: { fam: 'A220', variantKey: 'A220-300' },
    // Airbus Widebodies
    A332: { fam: 'A330/340', variantKey: 'A330-200' },
    A333: { fam: 'A330/340', variantKey: 'A330-300' },
    A338: { fam: 'A330/340', variantKey: 'A330-800' },
    A339: { fam: 'A330/340', variantKey: 'A330-900' },
    A346: { fam: 'A330/340', variantKey: 'A340-600' },
    A359: { fam: 'A350', variantKey: 'A350-900' },
    A35K: { fam: 'A350', variantKey: 'A350-1000' },
    A388: { fam: 'A380', variantKey: 'A380' },
    // Embraer E-Jets
    E170: { fam: 'E-JET', variantKey: 'E170' },
    E75S: { fam: 'E-JET', variantKey: 'E175' },
    E75L: { fam: 'E-JET', variantKey: 'E175' },
    E190: { fam: 'E-JET', variantKey: 'E190' },
    E290: { fam: 'E-JET', variantKey: 'E190-E2' },
    E195: { fam: 'E-JET', variantKey: 'E195' },
    E295: { fam: 'E-JET', variantKey: 'E195-E2' },
    // De Havilland Dash 8 / Q-Series
    DH8A: { fam: 'DASH-8', variantKey: 'Q100' },
    DH8B: { fam: 'DASH-8', variantKey: 'Q200' },
    DH8C: { fam: 'DASH-8', variantKey: 'Q300' },
    DH8D: { fam: 'DASH-8', variantKey: 'Q400' },
    // CRJ / ATR / McDonnell Douglas
    CRJ7: { fam: 'CRJ/ATR', variantKey: 'CRJ700' },
    CRJ9: { fam: 'CRJ/ATR', variantKey: 'CRJ900' },
    CRJX: { fam: 'CRJ/ATR', variantKey: 'CRJ1000' },
    AT72: { fam: 'CRJ/ATR', variantKey: 'ATR72' },
    AT75: { fam: 'CRJ/ATR', variantKey: 'ATR72' },
    AT76: { fam: 'CRJ/ATR', variantKey: 'ATR72' },
    MD11: { fam: 'MD-11', variantKey: 'MD-11' },
    MD82: { fam: 'MD-80', variantKey: 'MD-80' },
    MD83: { fam: 'MD-80', variantKey: 'MD-80' },
    MD88: { fam: 'MD-80', variantKey: 'MD-80' }
  };

  // =========================================================================
  // 4. VERIFIED 3D AIRCRAFT REPOS & UV-PAIRED LIVERY PACKS
  // =========================================================================
  const FG_GITHUB_REPOS = [
    // Priority Tier A: Modern 737 MAX, 787, A320, 737NG, Dash 8 Q400, 777, E-Jets & A220
    { repo: 'REXO-77/737-MAX',                         fam: 'B737-MAX', branches: ['main'],   priority: true },
    { repo: 'IskenderWang/787-family',                 fam: 'B787',     branches: ['main'],   priority: true },
    { repo: 'legoboyvdlp/A320-family',                 fam: 'A320',     branches: ['dev'],    priority: true },
    { repo: 'YV3399/737-800YV',                        fam: 'B737',     branches: ['master'], priority: true },
    { repo: 'D-ECHO/QSeries',                          fam: 'DASH-8',   branches: ['master'], priority: true },
    { repo: 'YV3399/E-jet-family-YV',                  fam: 'E-JET',    branches: ['master'], priority: true },
    { repo: 'franck-vmd/Boeing-777-Flightgear',        fam: 'B777',     branches: ['main'],   priority: true },
    { repo: 'GodBoyBr/CSeries',                        fam: 'A220',     branches: ['main'],   priority: true },
    { repo: 'omega13a/737-Next-Generation',            fam: 'B737',     branches: ['main'],   priority: true },
    // Priority Tier B: Widebodies, Narrowbodies & Regional Aircraft
    { repo: 'merspieler/A350-family',                  fam: 'A350',     branches: ['master'] },
    { repo: 'FGMEMBERS/A350XWB',                       fam: 'A350',     branches: ['master'] },
    { repo: 'JMaverick16/Airbus_A330',                 fam: 'A330/340', branches: ['master'] },
    { repo: 'omega13a/IDG-A33X-With-All-Liveries',     fam: 'A330/340', branches: ['main']   },
    { repo: 'omega13a/A320Family-With-All-Liveries',   fam: 'A320',     branches: ['main']   },
    { repo: 'Bombbird2001/A320Family',                 fam: 'A320',     branches: ['dev']    },
    { repo: 'Sadia2000/747-400',                       fam: 'B747',     branches: ['main']   },
    { repo: 'LincolnWorks-FlightGear/747-8i',          fam: 'B747',     branches: ['master'] },
    { repo: 'dogsaysmoo/767-300',                      fam: 'B767',     branches: ['main']   },
    { repo: 'Octal450/MD-11',                          fam: 'MD-11',    branches: ['master'] },
    { repo: 'Octal450/MD-80',                          fam: 'MD-80',     branches: ['master'] },
    { repo: 'FGMEMBERS/757-200',                       fam: 'B757',     branches: ['master'] },
    { repo: 'FGMEMBERS/A380-omega',                    fam: 'A380',     branches: ['master'] },
    { repo: 'FGMEMBERS/CRJ700-family',                 fam: 'CRJ/ATR',  branches: ['master'] },
    { repo: 'D-ECHO/ATR72',                            fam: 'CRJ/ATR',  branches: ['master'] },
    { repo: 'FGMEMBERS/787-8',                         fam: 'B787',     branches: ['master'] },
    { repo: 'FGMEMBERS/777',                           fam: 'B777',     branches: ['master'] },
    { repo: 'FGMEMBERS/747-400',                       fam: 'B747',     branches: ['master'] },
    { repo: 'FGMEMBERS/767-300',                       fam: 'B767',     branches: ['master'] },
    { repo: 'FGMEMBERS/737-300',                       fam: 'B737',     branches: ['master'] },
    { repo: 'FGMEMBERS/A340-600',                      fam: 'A330/340', branches: ['master'] }
  ];

  const FG_LIVERY_PACKS = [
    {
      repo: 'Pilot2938/Pilot2938-FG-liveries',
      targetMap: {
        'B787':     'IskenderWang/787-family',
        'A320':     'legoboyvdlp/A320-family',
        'B737':     'YV3399/737-800YV',
        'A330/340': 'JMaverick16/Airbus_A330',
        'A350':     'merspieler/A350-family',
        'A380':     'FGMEMBERS/A380-omega',
        'B747':     'LincolnWorks-FlightGear/747-8i',
        'B757':     'FGMEMBERS/757-200',
        'B777':     'franck-vmd/Boeing-777-Flightgear',
        'E-JET':    'YV3399/E-jet-family-YV',
        'MD-11':    'Octal450/MD-11',
        'DASH-8':   'D-ECHO/QSeries'
      },
      branches: ['main']
    },
    {
      repo: 'legoboyvdlp/A320-family-liveries',
      targetRepo: 'legoboyvdlp/A320-family',
      fam: 'A320',
      branches: ['master']
    },
    {
      repo: 'YV3399/B737800-Liveries',
      targetRepo: 'YV3399/737-800YV',
      fam: 'B737',
      branches: ['master']
    },
    {
      repo: 'naviat-dev/FG-Liveries',
      targetMap: {
        'A350':     'merspieler/A350-family',
        'B747':     'Sadia2000/747-400',
        'B787':     'IskenderWang/787-family',
        'A320':     'Bombbird2001/A320Family',
        'B767':     'dogsaysmoo/767-300',
        'A330/340': 'JMaverick16/Airbus_A330',
        'E-JET':    'YV3399/E-jet-family-YV',
        'B737':     'YV3399/737-800YV'
      },
      branches: ['main']
    },
    {
      repo: 'IskenderWang/IW-liveries',
      targetMap: {
        'A330/340': 'JMaverick16/Airbus_A330',
        'B737':     'YV3399/737-800YV',
        'B787':     'IskenderWang/787-family',
        'E-JET':    'YV3399/E-jet-family-YV'
      },
      branches: ['main']
    }
  ];

  // Protected core exterior airframe whitelist & word-bounded add-on filters
  const CORE_AIRFRAME_RE = /(?:^|[\/_\-\s.])(fuselage|fuse|body|hull|wing|wings|wingbox|aileron|flap|flaps|slat|slats|spoiler|spoilers|tail|tailcone|vstab|hstab|fin|rudder|elevator|stabilizer|nose|nosecone|radome|belly|fairing|pylon|nacelle|cowling|engine|engines|turbine|fan|prop|propeller|spinner|blade|sharklet|winglet|winglets|door|doors|hatch|window|windows|windshield|gear|wheel|wheels|tire|tyre|strut|bogie|737|738|739|max|787|777|747|757|767|a318|a319|a320|a321|a330|a340|a350|a380|a220|q400|dhc8|dh8|e170|e175|e190|e195|crj|atr|md11|md80)(?:$|[\/_\-\s.0-9])/i;
  const FG_ADDON_PATH_RE = /(?:^|[\/_\-\s.])(cockpit|flightdeck|virtual[_-]?cockpit|vc|interior|cabin|galley|instrument|instruments|overhead|pedestal|glareshield|yoke|sidestick|throttle|mcdu|ecam|eicas|pfd|lights|beacon|strobe|navlight|landinglight|taxilight|logolight|lightcone|lightbeam|halo|glow|flare|volumetric|shadow|shadows|pushback|jetway|boarding|groundservice|groundservices|services|gsx|pilot|copilot|captain|crew|passenger|passengers|pax|people|person|worker|driver|walker|chock|chocks|cones|gpu|epu|extpower|ext[_-]?pwr|asu|airstart|stair|stairs|airstair|airstairs|effect|effects|particle|particles|contrail|contrails|vortex|vortices|smoke|exhaust|flame|fire|vapor|condensation|spray|rain|frost|snow|tanker|refuel|truck|trucks|cater|catering|baggage|loader|cart|carts|tug|tugs|tractor|goldhofert|vehicle|vehicles|ramp|apron|tarmac|deice|deicing|lavatory|potable|extinguisher|barrier|ladder|gse|towbar|marshall|followme|airbp|uld|pallet|luggage|suitcase|pitot[_-]?cover|engine[_-]?cover|rbf|remove[_-]?before|cable|hose|clickspot|hotspot|pick|marker|helper|dummy|proxy|collider|bbox|sound|checklist|dialog|hud|canvas|submodel)(?:$|[\/_\-\s.])/i;
  const FG_ADDON_OBJ_RE = /(?:^|[\/_\-\s.])(shadow|shadows|beacon|strobe|nav[_-]?light|landing[_-]?light|taxi[_-]?light|logo[_-]?light|wing[_-]?light|light[_-]?cone|light[_-]?beam|halo|glow|flare|volumetric|chock|chocks|gpu|epu|ext[_-]?pwr|asu|stair|stairs|airstair|airstairs|pushback|jetway|groundservice|cockpit|flightdeck|interior|cabin|galley|seat|seats|pedestal|overhead|yoke|pilot|copilot|crew|pax|passenger|worker|person|walker|vortex|smoke|exhaust|flame|fire|contrail|vapor|spray|rain|frost|snow|tanker|refuel|truck|cater|catering|baggage|loader|cart|tug|tractor|vehicle|ramp|apron|deice|lavatory|extinguisher|barrier|ladder|gse|towbar|marshall|followme|airbp|uld|pallet|luggage|suitcase|pitot[_-]?cover|engine[_-]?cover|rbf|cable|hose|clickspot|hotspot|helper|dummy|proxy|collider|bbox|wiper|wipers)(?:$|[\/_\-\s.0-9])/i;
  const FG_ADDON_COND_RE = /(?:^|[\/_\-\s.])(groundservice|services|chock|chocks|cones|gpu|epu|ext[-_]?p|stair|stairs|airstair|cater|catering|fuel[-_]?truck|baggage|pushback|tug|pitot[-_]?cover|engine[-_]?cover|rbf|jetway|deice|cart|truck|loader|walker|followme|gse|shadow|light[-_]?cone|light[-_]?beam|halo|flare|smoke|vortex|contrail)(?:$|[\/_\-\s.])/i;

  // =========================================================================
  // 5. INTERNAL RUNTIME STATE & BOUNDED CACHES
  // =========================================================================
  let ldbUrl = DEFAULT_LDB_URL;
  let ldbCatalog = null;
  let ldbPromise = null;
  let indexPromise = null;
  let fastReadyPromise = null;
  let indexReady = false;
  let indexComplete = false;
  let githubRateLimitedUntil = 0;
  let binaryCacheBytes = 0;

  let liveriesList = [];
  const baseAircraftCatalog = Object.create(null);
  const repoFileStore = Object.create(null);
  const textCache = Object.create(null);
  const binaryCache = Object.create(null);
  const compiledGlbUrlCache = new Map();
  const inFlightCompiles = new Map();

  // =========================================================================
  // 6. INDEXEDDB & NETWORK HELPERS
  // =========================================================================
  function openIndexDb() {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') return resolve(null);
      try {
        const req = indexedDB.open('FSLS_Studio_LDB_Cache', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('ldbIndex')) db.createObjectStore('ldbIndex');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }

  async function readCachedIndex() {
    try {
      const db = await openIndexDb();
      if (!db) return null;
      return await new Promise((resolve) => {
        const tx = db.transaction('ldbIndex', 'readonly');
        const req = tx.objectStore('ldbIndex').get(INDEX_CACHE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (_) { return null; }
  }

  async function writeCachedIndex(payload) {
    try {
      const db = await openIndexDb();
      if (!db) return;
      const tx = db.transaction('ldbIndex', 'readwrite');
      tx.objectStore('ldbIndex').put(payload, INDEX_CACHE_KEY);
    } catch (_) {}
  }

  function setCompiledGlbCache(key, value) {
    if (compiledGlbUrlCache.has(key)) {
      const prev = compiledGlbUrlCache.get(key);
      if (prev && prev.url && prev.url !== value.url) {
        try { URL.revokeObjectURL(prev.url); } catch (_) {}
      }
      compiledGlbUrlCache.delete(key);
    }
    compiledGlbUrlCache.set(key, value);
    while (compiledGlbUrlCache.size > MAX_COMPILED_GLB_CACHE) {
      const oldestKey = compiledGlbUrlCache.keys().next().value;
      const oldestVal = compiledGlbUrlCache.get(oldestKey);
      compiledGlbUrlCache.delete(oldestKey);
      if (oldestVal && oldestVal.url) {
        try { URL.revokeObjectURL(oldestVal.url); } catch (_) {}
      }
    }
  }

  function storeBinaryBounded(url, buf) {
    const size = buf ? buf.byteLength : 0;
    if (!size || size > 35 * 1024 * 1024) return;
    if (binaryCache[url]) {
      binaryCacheBytes -= binaryCache[url].byteLength;
      delete binaryCache[url];
    }
    const keys = Object.keys(binaryCache);
    while (binaryCacheBytes + size > MAX_BINARY_CACHE_BYTES && keys.length > 0) {
      const oldest = keys.shift();
      if (binaryCache[oldest]) {
        binaryCacheBytes -= binaryCache[oldest].byteLength;
        delete binaryCache[oldest];
      }
    }
    binaryCache[url] = buf;
    binaryCacheBytes += size;
  }

  async function fetchWithTimeout(url, init = {}, timeoutMs = FETCH_TIMEOUT_MS) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      return await fetch(url, { ...init, signal: ctrl ? ctrl.signal : undefined });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function fetchTextCached(url) {
    if (textCache[url]) return textCache[url];
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const txt = await res.text();
    if (Object.keys(textCache).length > 500) delete textCache[Object.keys(textCache)[0]];
    textCache[url] = txt;
    return txt;
  }

  async function fetchBinaryCached(url) {
    if (binaryCache[url]) return binaryCache[url];
    const res = await fetchWithTimeout(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    storeBinaryBounded(url, buf);
    return buf;
  }

  function hexToRgb01(hex) {
    const clean = (hex || '#00A19C').replace('#', '');
    const n = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16) || 0;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1.0];
  }

  function fgRawUrl(path) {
    return `https://gitlab.com/api/v4/projects/${FGDATA_PROJECT}/repository/files/${encodeURIComponent(path || '')}/raw?ref=${FGDATA_REF}`;
  }

  function ghRawUrl(repo, branch, path) {
    const enc = (path || '').split('/').map(encodeURIComponent).join('/');
    return `https://raw.githubusercontent.com/${repo}/${branch}/${enc}`;
  }

  function getRepoFiles(item) {
    if (item.repoKey && repoFileStore[item.repoKey]) return repoFileStore[item.repoKey];
    if (item.repo && repoFileStore[`${item.repo}@${item.branch || 'master'}`]) {
      return repoFileStore[`${item.repo}@${item.branch || 'master'}`];
    }
    return [];
  }

  // =========================================================================
  // 7. AIRLINE & AIRCRAFT TYPECODE HOOKUP RESOLVERS
  // =========================================================================
  function matchesAirlineToken(haystack, token) {
    const cleanTok = (token || '').trim().toLowerCase();
    if (!cleanTok) return false;
    const lowHay = (haystack || '').toLowerCase();
    if (cleanTok.length >= 5) return lowHay.includes(cleanTok);
    const escaped = cleanTok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(lowHay);
  }

  /**
   * Resolves ANY airline identifier or live flight callsign:
   *  - IATA: 'WS', 'AC', 'PD', 'UA', 'DL', 'AA', 'WN', 'BA', 'EK', ...
   *  - ICAO: 'WJA', 'ACA', 'POE', 'UAL', 'DAL', 'AAL', 'SWA', 'BAW', ...
   *  - Callsign: 'WJA142', 'WS142', 'ACA856', 'PD204', 'UAL901', ...
   *  - Airline Name: 'WestJet', 'Air Canada', 'Porter Airlines', ...
   */
  function resolveAirline(codeOrCallsign) {
    if (!codeOrCallsign) return null;
    if (typeof codeOrCallsign === 'object' && codeOrCallsign.icao) {
      return AIRLINE_BY_ICAO[codeOrCallsign.icao.toUpperCase()] || codeOrCallsign;
    }
    const raw = String(codeOrCallsign).trim();
    if (!raw) return null;
    const up = raw.toUpperCase();
    const low = raw.toLowerCase();

    // 1. Direct ICAO or IATA exact match
    if (AIRLINE_BY_ICAO[up]) return AIRLINE_BY_ICAO[up];
    if (AIRLINE_BY_IATA[up]) return AIRLINE_BY_IATA[up];
    if (AIRLINE_BY_NAME[low]) return AIRLINE_BY_NAME[low];

    // 2. Callsign prefix extraction (e.g., WJA142 -> WJA, WS142 -> WS, 6E204 -> 6E)
    const icaoCallsignM = up.match(/^([A-Z]{3})\d+[A-Z]?$/);
    if (icaoCallsignM && AIRLINE_BY_ICAO[icaoCallsignM[1]]) {
      return AIRLINE_BY_ICAO[icaoCallsignM[1]];
    }
    const iataCallsignM = up.match(/^([A-Z0-9]{2})\d+[A-Z]?$/);
    if (iataCallsignM && AIRLINE_BY_IATA[iataCallsignM[1]]) {
      return AIRLINE_BY_IATA[iataCallsignM[1]];
    }

    // 3. Token match against airline names/aliases
    for (const a of AIRLINES) {
      if (a.tokens.some(t => matchesAirlineToken(low, t))) return a;
    }
    return null;
  }

  /**
   * Auto-tags a livery entry with its canonical airline hookup (`airlineIcao`, `airlineIata`, `airlineName`).
   */
  function tagLiveryWithAirlineHookup(item) {
    const afLow = (item.airlineFolder || '').trim().toLowerCase();
    if (!afLow) return item;

    let best = null;
    let bestScore = 0;
    for (const a of AIRLINES) {
      const icaoLow = a.icao.toLowerCase();
      const iataLow = (a.iata || '').toLowerCase();
      let score = 0;
      if (afLow === icaoLow) score = 120;
      else if (matchesAirlineToken(afLow, icaoLow)) score = 100;
      else if (iataLow && (afLow === iataLow || new RegExp(`(^|[_\\-\\s])${iataLow}([_\\-\\s]|$)`, 'i').test(afLow))) score = 85;
      else if (a.tokens.some(t => t.length >= 3 && matchesAirlineToken(afLow, t))) score = 90;
      if (score > bestScore) {
        bestScore = score;
        best = a;
      }
    }

    if (best) {
      item.airlineIcao = best.icao;
      item.airlineIata = best.iata;
      item.airlineName = best.name;
    } else {
      item.airlineIcao = item.airlineIcao || null;
      item.airlineIata = item.airlineIata || null;
      item.airlineName = item.airlineName || item.airlineFolder;
    }
    return item;
  }

  /**
   * Resolves an ICAO aircraft typecode (e.g. 'B38M', 'DH8D', 'B789', 'A20N')
   * or family name ('B737-MAX', 'DASH-8') to `{ fam, variantKey }`.
   */
  function resolveTypecode(typecodeOrFam) {
    if (!typecodeOrFam) return { fam: null, variantKey: null };
    const up = String(typecodeOrFam).trim().toUpperCase();
    if (ICAO_TYPECODE_MAP[up]) return { ...ICAO_TYPECODE_MAP[up] };
    if (AIRFRAME_FAMILIES.includes(up)) return { fam: up, variantKey: null };
    const variantKey = extractVariantKey(up);
    const fam = classifyFgFolder(up) || (variantKey ? classifyFgFolder(variantKey) : null);
    return { fam, variantKey };
  }

  function catalogVariant(entry, path) {
    const hint = entry.repo + ' ' + path;
    const folder = path.match(/liveries[-_](\d+)(?!\d)/i)?.[1];
    if (entry.fam === 'B777' && ['200','300'].includes(folder)) return '777-' + folder;
    if (entry.fam === 'B737-MAX' && ['7','8','9','10'].includes(folder)) return '737-MAX-' + folder;
    return extractVariantKey(hint);
  }

  function extractVariantKey(text) {
    const s = (text || '').toLowerCase();
    if (/737[-_\s]?max[-_\s]?10|max[-_\s]?10|737[-_\s]?10\b|7m10|b3xm/i.test(s)) return '737-MAX-10';
    if (/737[-_\s]?max[-_\s]?9|max[-_\s]?9|737[-_\s]?9\b|7m9|b39m/i.test(s)) return '737-MAX-9';
    if (/737[-_\s]?max[-_\s]?7|max[-_\s]?7|737[-_\s]?7\b|7m7|b37m/i.test(s)) return '737-MAX-7';
    if (/737[-_\s]?max[-_\s]?8|max[-_\s]?8|737[-_\s]?8\b|7m8|b38m|737[-_\s]?max/i.test(s)) return '737-MAX-8';
    if (/737[-_\s]?900|739|liveries[-_]900/i.test(s)) return '737-900';
    if (/737[-_\s]?800|738|737800|liveries[-_]800/i.test(s)) return '737-800';
    if (/737[-_\s]?700|737[-_\s]?7g|73g|liveries[-_]700/i.test(s)) return '737-700';
    if (/737[-_\s]?600|736|liveries[-_]600/i.test(s)) return '737-600';
    if (/737[-_\s]?300|733/i.test(s)) return '737-300';
    if (/787[-_\s]?10|78x|b78x|liveries[-_]10\b/i.test(s)) return '787-10';
    if (/787[-_\s]?9|789|b789|liveries[-_]9\b/i.test(s)) return '787-9';
    if (/787[-_\s]?8|788|b788|liveries[-_]8\b/i.test(s)) return '787-8';
    if (/777[-_\s]?300er|77w|777[-_\s]?300|773/i.test(s)) return '777-300';
    if (/777[-_\s]?200lr|77l|777[-_\s]?200er|777[-_\s]?200|772|777f\b/i.test(s)) return '777-200';
    if (/747[-_\s]?8|748/i.test(s)) return '747-8';
    if (/747[-_\s]?400|744/i.test(s)) return '747-400';
    if (/757[-_\s]?300|753/i.test(s)) return '757-300';
    if (/757[-_\s]?200|752/i.test(s)) return '757-200';
    if (/767[-_\s]?300|763/i.test(s)) return '767-300';
    if (/a320[-_\s]?251n|a320neo[-_\s]?cfm|a320neo[-_\s]?leap|a20n[-_\s]?cfm/i.test(s)) return 'A320neo-CFM';
    if (/a320[-_\s]?271n|a320neo[-_\s]?pw|a20n[-_\s]?pw/i.test(s)) return 'A320neo-PW';
    if (/a320[-_\s]?232|a320[-_\s]?200[-_\s]?iae|a320[-_\s]?iae/i.test(s)) return 'A320-IAE';
    if (/a320[-_\s]?214|a320[-_\s]?200[-_\s]?cfm|a320[-_\s]?cfm|a320[-_\s]?111/i.test(s)) return 'A320-CFM';
    if (/a321neo|a21n/i.test(s)) return 'A321neo';
    if (/a321|321/i.test(s)) return 'A321';
    if (/a319|319/i.test(s)) return 'A319';
    if (/a318|318/i.test(s)) return 'A318';
    if (/a320neo|a20n/i.test(s)) return 'A320neo-CFM';
    if (/a320/i.test(s)) return 'A320-CFM';
    if (/a330[-_\s]?3[0-9]{2}|a333|330[-_\s]?300/i.test(s)) return 'A330-300';
    if (/a330[-_\s]?2[0-9]{2}|a332|330[-_\s]?200/i.test(s)) return 'A330-200';
    if (/a340[-_\s]?600|a346/i.test(s)) return 'A340-600';
    if (/a350[-_\s]?1000|a35k|35k/i.test(s)) return 'A350-1000';
    if (/a350[-_\s]?900|a359|a350xwb|a350/i.test(s)) return 'A350-900';
    if (/a380|388/i.test(s)) return 'A380';
    if (/cs300|a220[-_\s]?300|bcs3/i.test(s)) return 'A220-300';
    if (/cs100|a220[-_\s]?100|bcs1/i.test(s)) return 'A220-100';
    if (/lineage/i.test(s)) return 'Lineage-1000';
    if (/e[-_\s]?195|erj[-_\s]?195|e95/i.test(s)) return 'E195';
    if (/e[-_\s]?190|erj[-_\s]?190|e90/i.test(s)) return 'E190';
    if (/e[-_\s]?175|erj[-_\s]?175|e75/i.test(s)) return 'E175';
    if (/e[-_\s]?170|erj[-_\s]?170|e70/i.test(s)) return 'E170';
    if (/q400|dhc[-_\s]?8[-_\s]?400|dh8d|dh4|liveries[-_]400/i.test(s)) return 'Q400';
    if (/q300|dhc[-_\s]?8[-_\s]?300|dh8c|dh3|liveries[-_]300/i.test(s)) return 'Q300';
    if (/q200|dhc[-_\s]?8[-_\s]?200|dh8b|dh2|liveries[-_]200/i.test(s)) return 'Q200';
    if (/q100|dhc[-_\s]?8[-_\s]?100|dh8a|dh1|liveries[-_]100/i.test(s)) return 'Q100';
    if (/crj[-_\s]?1000|crk/i.test(s)) return 'CRJ1000';
    if (/crj[-_\s]?900|cr9/i.test(s)) return 'CRJ900';
    if (/crj[-_\s]?700|cr7/i.test(s)) return 'CRJ700';
    if (/atr[-_\s]?72|at7/i.test(s)) return 'ATR72';
    if (/md[-_\s]?11/i.test(s)) return 'MD-11';
    if (/md[-_\s]?8[0-8]/i.test(s)) return 'MD-80';
    return null;
  }

  function classifyFgFolder(folderName) {
    const low = (folderName || '').toLowerCase();
    if (/^(73m|7m7|7m8|7m9|737[-_]?max|b38m|b39m|b37m|max8|max9)/i.test(low) || /737.*max/i.test(low)) return 'B737-MAX';
    if (/^(737|736|738|739|73g|73h|73w|73c|73f|73j|b73)/i.test(low)) return 'B737';
    if (/^(787|788|789|78x|b78)/i.test(low)) return 'B787';
    if (/^(777|772|773|77l|77w|77f|b77)/i.test(low)) return 'B777';
    if (/^(747|744|748|74s|74f|74y|b74)/i.test(low)) return 'B747';
    if (/^(767|762|763|764|b76)/i.test(low)) return 'B767';
    if (/^(757|752|753|b75)/i.test(low)) return 'B757';
    if (/^(a220|cs1|cs3|bcs|221|223)/i.test(low)) return 'A220';
    if (/^(a318|a319|a320|a321|318|319|320|321|32a|32n|32q|b717|717|md8|md9)/i.test(low)) return 'A320';
    if (/^(a330|a340|330|332|333|338|339|342|343|345|346)/i.test(low)) return 'A330/340';
    if (/^(a350|350|359|35k)/i.test(low)) return 'A350';
    if (/^(a380|380|388)/i.test(low)) return 'A380';
    if (/^md-?8[0-8]/i.test(low)) return 'MD-80';
    if (/^(md11|md-11)/i.test(low)) return 'MD-11';
    if (/^(e-?170|e-?175|e-?190|e-?195|e290|e295|e70|e75|e90|e95|erj17|erj19|embraer|e-?jet)/i.test(low)) return 'E-JET';
    if (/^(dh8|dh4|dh3|dh2|dh1|dhc8|dhc-8|dash-?8|q400|q300|q200|q100|qseries)/i.test(low)) return 'DASH-8';
    if (/^(crj|cr2|cr7|cr9|crk|atr|at4|at7|e145|erj|f70|f100|sf34|saab|rj85|bae|dhc)/i.test(low)) return 'CRJ/ATR';
    return null;
  }

  function matchVariantModel(variantKey, modelXmlCandidates, acCandidates) {
    const xmls = Array.isArray(modelXmlCandidates) ? modelXmlCandidates : [];
    const acs = Array.isArray(acCandidates) ? acCandidates : [];
    if (!variantKey) {
      return { modelXmlPath: xmls[0] || null, primary: acs[0] || null, ordered: acs };
    }
    const aliases = {
      '737-MAX-7':   ['737-7', 'max-7', 'max7'],
      '737-MAX-8':   ['737-8', 'max-8', 'max8'],
      '737-MAX-9':   ['737-9', 'max-9', 'max9'],
      '737-MAX-10':  ['737-10', 'max-10', 'max10'],
      '737-600':     ['737-600', '736'],
      '737-700':     ['737-700', '737-7', '73g'],
      '737-800':     ['737-800', '738'],
      '737-900':     ['737-900', '739'],
      '787-8':       ['787-8', '788'],
      '787-9':       ['787-9', '789'],
      '787-10':      ['787-10', '78x'],
      '777-200':     ['777-200er', '777-200lr', '777-200', '772'],
      '777-300':     ['777-300er', '777-300', '773'],
      '747-400':     ['747-400', '744'],
      '747-8':       ['747-8i', '747-8', '748'],
      'A320-CFM':    ['a320-200-cfm', 'a320-214', 'a320-cfm', 'a320-200'],
      'A320-IAE':    ['a320-200-iae', 'a320-232', 'a320-iae', 'a320-200'],
      'A320neo-CFM': ['a320neo-cfm', 'a320-251n', 'a320neo-leap', 'a320neo'],
      'A320neo-PW':  ['a320neo-pw', 'a320-271n', 'a320neo'],
      'A330-200':    ['a330-243', 'a330-203', 'a330-223', 'a330-200', 'a332'],
      'A330-300':    ['a330-343', 'a330-303', 'a330-323', 'a330-300', 'a333'],
      'A350-900':    ['a350-900', 'a350xwb', 'a359', 'a350'],
      'A350-1000':   ['a350-1000', 'a35k'],
      'A220-100':    ['cs100', 'a220-100'],
      'A220-300':    ['cs300', 'a220-300'],
      'E170':        ['e170', 'erj170', '170'],
      'E175':        ['e175', 'erj175', '175'],
      'E190':        ['e190', 'erj190', '190'],
      'E195':        ['e195', 'erj195', '195'],
      'Lineage-1000':['lineage', 'e190'],
      'Q100':        ['q100', 'dhc8-100', '100'],
      'Q200':        ['q200', 'dhc8-200', '200'],
      'Q300':        ['q300', 'dhc8-300', '300'],
      'Q400':        ['q400', 'dhc8-400', '400'],
      'CRJ700':      ['crj700'],
      'CRJ900':      ['crj900'],
      'CRJ1000':     ['crj1000']
    }[variantKey] || [variantKey.toLowerCase()];

    const scoreFile = (p) => {
      const base = (p || '').split('/').pop().toLowerCase();
      const low = (p || '').toLowerCase();
      for (let i = 0; i < aliases.length; i++) {
        const a = aliases[i];
        if (base.includes(a)) return 100 - i * 8 + (base === a + ".xml" || base === a + ".ac" ? 15 : 0);
        if (low.includes(a)) return 75 - i * 8;
      }
      return 0;
    };

    const rankedXml = xmls.map(x => ({ x, s: scoreFile(x) })).sort((a, b) => b.s - a.s);
    const rankedAc = acs.map(a => ({ a, s: scoreFile(a) })).sort((a, b) => b.s - a.s);
    return {
      modelXmlPath: (rankedXml[0] && rankedXml[0].s > 0) ? rankedXml[0].x : (rankedAc[0]?.s > 0 ? null : xmls[0] || null),
      primary: (rankedAc[0] && rankedAc[0].s > 0) ? rankedAc[0].a : (acs[0] || null),
      ordered: rankedAc.map(r => r.a)
    };
  }

  // =========================================================================
  // 8. TIER 1 (FSLS LDB FIREBASE) & TIER 2 (REPOSITORY + LIVERY PACK INDEXER)
  // =========================================================================
  async function fetchFslsLdbCatalog() {
    if (ldbCatalog !== null) return ldbCatalog;
    if (ldbPromise) return ldbPromise;
    ldbPromise = (async () => {
      try {
        const res = await fetchWithTimeout(`${ldbUrl}/liveries.json`, {}, 6000);
        if (res.ok) {
          const data = await res.json();
          if (data && typeof data === 'object') {
            ldbCatalog = data;
            return ldbCatalog;
          }
        }
      } catch (_) {}
      ldbCatalog = {};
      return ldbCatalog;
    })();
    return ldbPromise;
  }

  function findLdbEntry(airline, preferredFam = null) {
    if (!ldbCatalog || typeof ldbCatalog !== 'object' || !airline) return null;
    const icao = (airline.icao || '').toUpperCase();
    const fam = preferredFam || airline.defaultFam;
    const direct = ldbCatalog[icao] || ldbCatalog[icao.toLowerCase()];
    if (!direct) return null;
    if (typeof direct.glbUrl === 'string') return !direct.fam || direct.fam === fam ? direct : null;
    if (direct[fam] && typeof direct[fam].glbUrl === 'string') return direct[fam];
    return Object.values(direct).find(v => v && v.fam === fam && typeof v.glbUrl === 'string') || null;
  }

  function resolveRepoRelativePath(baseFilePath, relPath) {
    const cleanRel = (relPath || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel) return '';
    const baseParts = (baseFilePath || '').split('/');
    baseParts.pop();
    for (const seg of cleanRel.split('/')) {
      if (seg === '..') baseParts.pop();
      else if (seg && seg !== '.') baseParts.push(seg);
    }
    return baseParts.join('/');
  }

  function findFileInTree(allFiles, rawPath, contextPath = '') {
    if (!rawPath || !Array.isArray(allFiles) || allFiles.length === 0) return null;
    let clean = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
    clean = clean.replace(/^Aircraft\/[^/]+\//i, '');
    const lowClean = clean.toLowerCase();
    const exactRoot = allFiles.find(f => f.toLowerCase() === lowClean);
    if (exactRoot) return exactRoot;
    if (contextPath) {
      const rel = resolveRepoRelativePath(contextPath, clean).toLowerCase();
      const exactRel = allFiles.find(f => f.toLowerCase() === rel);
      if (exactRel) return exactRel;
    }
    const exactModels = allFiles.find(f => f.toLowerCase() === `models/${lowClean}`);
    if (exactModels) return exactModels;
    const suffixHit = allFiles.find(f => f.toLowerCase().endsWith(`/${lowClean}`));
    if (suffixHit) return suffixHit;
    const base = lowClean.split('/').pop();
    return allFiles.find(f => f.toLowerCase().split('/').pop() === base) || null;
  }

  async function listGithubRepoFiles(repo, branches) {
    const branchList = Array.isArray(branches) && branches.length > 0 ? branches : ['main', 'master'];
    for (const br of branchList) {
      try {
        const jsdRes = await fetchWithTimeout(`https://data.jsdelivr.net/v1/package/gh/${repo}@${br}/flat`, {}, 9000);
        if (jsdRes.ok) {
          const data = await jsdRes.json();
          if (data && Array.isArray(data.files) && data.files.length > 0) {
            const files = data.files.map(f => f.name.replace(/^\/+/, ''));
            const repoKey = `${repo}@${br}`;
            repoFileStore[repoKey] = files;
            return { branch: br, files, repoKey };
          }
        }
      } catch (_) {}
    }

    if (Date.now() > githubRateLimitedUntil) {
      for (const primaryBr of branchList) {
      try {
        const ghRes = await fetchWithTimeout(`https://api.github.com/repos/${repo}/git/trees/${primaryBr}?recursive=1`, {}, 9500);
        if (ghRes.status === 403 || ghRes.status === 429) {
          githubRateLimitedUntil = Date.now() + 15 * 60 * 1000;
          return null;
        }
        if (ghRes.ok) {
          const data = await ghRes.json();
          if (data && Array.isArray(data.tree) && data.tree.length > 0) {
            const files = data.tree.filter(t => t.type === 'blob').map(t => t.path);
            const repoKey = `${repo}@${primaryBr}`;
            repoFileStore[repoKey] = files;
            return { branch: primaryBr, files, repoKey };
          }
        }
      } catch (_) {}
      }
    }
    return null;
  }

  async function fetchFgTree(path) {
    const allItems = [];
    let page = 1;
    while (page <= 10) {
      const url = `https://gitlab.com/api/v4/projects/${FGDATA_PROJECT}/repository/tree?path=${encodeURIComponent(path)}&ref=${FGDATA_REF}&per_page=100&page=${page}`;
      const res = await fetchWithTimeout(url);
      if (!res.ok) throw new Error(`FGDATA HTTP ${res.status}`);
      const chunk = await res.json();
      if (!Array.isArray(chunk) || chunk.length === 0) break;
      allItems.push(...chunk);
      const nextPage = res.headers.get('X-Next-Page');
      if (!nextPage) break;
      page = parseInt(nextPage, 10) || (page + 1);
    }
    return allItems;
  }

  function parseLiveryXmlTextures(xmlTxt, xmlPath, resolverFn) {
    const resolvedTexPaths = [];
    const texSlots = {};
    const tagRe = /<(texture(?:-[a-z0-9_-]+)?)[^>]*>([^<]+)<\/\1>/gi;
    let m;
    while ((m = tagRe.exec(xmlTxt)) !== null) {
      const tag = (m[1] || 'texture').toLowerCase();
      const tm = (m[2] || '').trim();
      if (!tm || /lightmap|night|bump|normal|spec|rough|glass|shadow|emission|reflection/i.test(tm)) continue;
      const hit = resolverFn(tm, xmlPath);
      if (!hit || !/\.(png|jpg|jpeg|rgb|dds)$/i.test(hit)) continue;

      const ctxBefore = xmlTxt.slice(Math.max(0, m.index - 110), m.index).toLowerCase();
      const fileLow = hit.split('/').pop().toLowerCase();
      let slotKey = 'fuselage';
      if (/engine|nacelle|fan|cowling|pylon/i.test(`${tag} ${fileLow}`) || /<livery[-_]?engine|<engine/i.test(ctxBefore)) {
        slotKey = 'engine';
      } else if (/wing|sharklet|winglet|flap/i.test(`${tag} ${fileLow}`) || /<livery[-_]?wing|<wing/i.test(ctxBefore)) {
        slotKey = 'wing';
      } else if (/tail|fin|vstab|stab/i.test(`${tag} ${fileLow}`) || /<livery[-_]?tail|<tail/i.test(ctxBefore)) {
        slotKey = 'tail';
      }
      if (!resolvedTexPaths.includes(hit)) resolvedTexPaths.push(hit);
      if (!texSlots[slotKey]) texSlots[slotKey] = hit;
    }
    return { resolvedTexPaths, texSlots };
  }

  async function indexGithubFlightGearRepo(entry) {
    const results = [];
    const listed = await listGithubRepoFiles(entry.repo, entry.branches);
    if (!listed) return results;
    const { branch, files, repoKey } = listed;

    const acCandidates = files.filter(p => /\.ac$/i.test(p) && !FG_ADDON_PATH_RE.test(p));
    if (acCandidates.length === 0) return results;

    acCandidates.sort((a, b) => {
      const score = (p) => {
        const low = p.toLowerCase();
        let s = 0;
        if (/^models\/[^/]+\.ac$/i.test(p)) s += 45;
        else if (/models\/[^/]+\.ac$/i.test(p)) s += 30;
        if (/787|737|max|a320|a321|a319|a350|a380|777|747|757|767|a330|a340|q400|dhc8|dh8|e195|e190|e175|e170|crj|a220|atr|fuselage|exterior/i.test(low)) s += 25;
        if (/wing|engine|tail|gear|wheel/i.test(low)) s -= 20;
        if (/human\/|autopush|\/(empty|rat|firetank)\.ac$/i.test(low)) s -= 150;
        if (/\/(777-200|737-8|cs300)\.ac$/i.test(low)) s += 40;
        return s - p.split('/').length * 2;
      };
      return score(b) - score(a);
    });

    const xmlSkipRe = /cockpit|flightdeck|interior|cabin|instrument|panel|seat|pedestal|overhead|yoke|light|beacon|strobe|shadow|pushback|jetway|ground|service|pilot|crew|chock|gpu|stair|airstair|effect|particle|contrail|vortex|smoke|fuel|truck|cater|baggage|cargo|loader|belt|cart|tug|tractor|vehicle|bus|van|car|ramp|deice|wingflex|door|sound|checklist|dialog|hud|canvas|liver(y|ies)|submodel|paintkit|set\.xml$|common\.xml$|main\.xml$|help\.xml$|keyboard\.xml$|views\.xml$|system/i;
    const modelXmlCandidates = files.filter(p =>
      /^models\/(?:[^/]+\/){0,2}[^/]+\.xml$/i.test(p) && !xmlSkipRe.test(p)
    );
    modelXmlCandidates.sort((a, b) => {
      const score = (p) => {
        const low = p.toLowerCase();
        let s = 0;
        if (/^models\/[^/]+\.xml$/i.test(p)) s += 40;
        if (/a320-200-cfm|a320-200-iae|a320neo|737-max|737-8|737-800|787-9|787-8|787-10|777-300|777-200|q400|dhc8-400|e195|e190|a350|a330|747|757|767|a380|md-11|md-80|crj|atr|cs300|a220/i.test(low)) s += 35;
        if (/engine|wing|gear|tail|prop|wheel|pylon|flap|slat|rudder|elevator|aileron|eicas|autopush|human\/|-(fo|capt)\.xml/i.test(low)) s -= 100;
        return s - p.split('/').length * 3;
      };
      return score(b) - score(a);
    });

    const repoShort = entry.repo.split('/')[1];
    baseAircraftCatalog[entry.repo] = {
      repo: entry.repo,
      branch,
      repoKey,
      fam: entry.fam,
      folder: repoShort,
      acPath: acCandidates[0],
      acPaths: acCandidates,
      modelXmlPath: modelXmlCandidates[0] || null,
      modelXmlCandidates
    };

    const liveryXmlFiles = files.filter(p => /liver(y|ies)[^/]*\/.*\.xml$/i.test(p) && !/paintkit|sources\//i.test(p));
    const coveredTexPaths = new Set();

    if (liveryXmlFiles.length > 0) {
      for (let i = 0; i < liveryXmlFiles.length; i += 14) {
        const batch = liveryXmlFiles.slice(i, i + 14);
        await Promise.all(batch.map(async (xmlPath) => {
          try {
            const xmlTxt = await fetchTextCached(ghRawUrl(entry.repo, branch, xmlPath));
            const nameM = xmlTxt.match(/<name[^>]*>([^<]+)<\/name>/i);
            const rawName = nameM ? nameM[1].trim() : xmlPath.split('/').pop().replace(/\.xml$/i, '');
            const { resolvedTexPaths, texSlots } = parseLiveryXmlTextures(xmlTxt, xmlPath, (tm, xp) =>
              findFileInTree(files, tm, xp)
              || findFileInTree(files, `Liveries/${tm}`, xp)
              || findFileInTree(files, `Liveries-400/${tm}`, xp)
              || findFileInTree(files, `Liveries-9/${tm}`, xp)
              || findFileInTree(files, `Liveries-8/${tm}`, xp)
            );
            if (resolvedTexPaths.length === 0) return;
            resolvedTexPaths.forEach(tp => coveredTexPaths.add(tp));

            const parentDir = xmlPath.split('/').slice(-2, -1)[0] || '';
            const cleanName = /liver/i.test(parentDir) ? rawName : `${parentDir} ${rawName}`;
            const variantKey = catalogVariant(entry, resolvedTexPaths.join(" ") + " " + xmlPath + " " + cleanName);
            const picked = matchVariantModel(variantKey, modelXmlCandidates, acCandidates);
            const inferredFam = entry.fam;
            const primaryTex = texSlots.fuselage || resolvedTexPaths[0];

            results.push(tagLiveryWithAirlineHookup({
              id: `ghxml:${entry.repo}:${xmlPath}`,
              source: 'FSLS Studio LDB',
              host: 'github',
              hasXmlLivery: true,
              repo: entry.repo,
              branch,
              repoKey,
              modelXmlPath: picked.modelXmlPath,
              variantKey,
              fam: inferredFam,
              folder: variantKey || repoShort,
              airlineFolder: cleanName,
              acPath: picked.primary,
              acPaths: picked.ordered,
              texPath: primaryTex,
              texPaths: [primaryTex, ...resolvedTexPaths.filter(p => p !== primaryTex)],
              texSlots,
              label: `${variantKey || repoShort} — ${cleanName}`
            }));
          } catch (_) {}
        }));
      }
    }

    const liveryTexFiles = files.filter(p =>
      /liver(y|ies)[^/]*\//i.test(p) &&
      !coveredTexPaths.has(p) &&
      /\.(png|jpg|jpeg|rgb|dds)$/i.test(p) &&
      !/lightmap|night|bump|normal|spec|rough|[-_](wing|wings|engine|engines|tail|nacelle|prop|gear)|logo|thumb|preview|icon|blank|paintkit|cabin|interior|seat|wheel|glass|sources\//i.test(p)
    );

    const resRank = (p) => /(?:^|\/|[_-])2048(?:\/|[_-]|$)/i.test(p) ? 4
      : /(?:^|\/|[_-])4096(?:\/|[_-]|$)/i.test(p) ? 3
      : /(?:^|\/|[_-])1024(?:\/|[_-]|$)/i.test(p) ? 2 : 3;
    const byLogicalKey = new Map();
    for (const tp of liveryTexFiles) {
      const key = tp.toLowerCase().replace(/(?:^|\/|[_-])(1024|2048|4096)(?=\/|[_-]|$)/g, '_res');
      const prev = byLogicalKey.get(key);
      if (!prev || resRank(tp) > resRank(prev)) byLogicalKey.set(key, tp);
    }

    Array.from(byLogicalKey.values()).forEach(texPath => {
      const fileName = texPath.split('/').pop().replace(/\.(png|jpg|jpeg|rgb|dds)$/i, '');
      const parentDir = texPath.split('/').slice(-2, -1)[0] || '';
      const cleanName = /liver/i.test(parentDir) ? fileName : `${parentDir} ${fileName}`;
      const variantKey = catalogVariant(entry, texPath);
      const picked = matchVariantModel(variantKey, modelXmlCandidates, acCandidates);
      const inferredFam = entry.fam;
      results.push(tagLiveryWithAirlineHookup({
        id: `gh:${entry.repo}:${texPath}`,
        source: 'FSLS Studio LDB',
        host: 'github',
        repo: entry.repo,
        branch,
        repoKey,
        modelXmlPath: picked.modelXmlPath,
        variantKey,
        fam: inferredFam,
        folder: variantKey || repoShort,
        airlineFolder: cleanName,
        acPath: picked.primary,
        acPaths: picked.ordered,
        texPath,
        texPaths: [texPath],
        texSlots: { fuselage: texPath },
        label: `${variantKey || repoShort} — ${cleanName}`
      }));
    });

    return results;
  }

  async function indexLiveryPackRepo(pack, baseAircraftList) {
    const results = [];
    const listed = await listGithubRepoFiles(pack.repo, pack.branches);
    if (!listed) return results;
    const { branch, files, repoKey } = listed;
    const packShort = pack.repo.split('/')[1];

    const xmlFiles = files.filter(p => /\.xml$/i.test(p) && !/model|anim|cockpit|panel|paintkit|sources\/|fictional|follow-?me|e-tron/i.test(p));
    const imgFiles = files.filter(p =>
      /\.(png|jpg|jpeg|rgb|dds)$/i.test(p) &&
      !/lightmap|night|bump|normal|spec|rough|logo|thumb|preview|icon|blank|paintkit|cabin|interior|seat|wheel|gear|glass|sources\/|fictional|follow-?me|e-tron/i.test(p)
    );

    const resRank = (p) => /(?:^|\/|[_-])2048(?:\/|[_-]|$)/i.test(p) ? 4
      : /(?:^|\/|[_-])4096(?:\/|[_-]|$)/i.test(p) ? 3
      : /(?:^|\/|[_-])1024(?:\/|[_-]|$)/i.test(p) ? 2 : 3;

    const findBestPackTex = (tm, xmlPath) => {
      const direct = findFileInTree(files, tm, xmlPath);
      if (direct) return direct;
      const base = (tm || '').trim().replace(/\\/g, '/').split('/').pop().toLowerCase();
      if (!base) return null;
      const xmlDir = xmlPath.split('/').slice(0, -1).join('/').toLowerCase();
      const matches = imgFiles.filter(f => f.toLowerCase().split('/').pop() === base);
      if (matches.length === 0) return null;
      matches.sort((a, b) => {
        const dirScore = (p) => (xmlDir && p.toLowerCase().startsWith(xmlDir + '/')) ? 10 : 0;
        return (dirScore(b) + resRank(b)) - (dirScore(a) + resRank(a));
      });
      return matches[0];
    };

    const findBaseFor = (hint, explicitFam) => {
      const low = (hint || '').toLowerCase();
      const variantKey = extractVariantKey(hint);
      const famHit = explicitFam
        || (/737[-_]?max|max8|max9|b38m/i.test(low) ? 'B737-MAX' : null)
        || (/737|738|739|736/i.test(low) ? 'B737' : null)
        || (/787|788|789/i.test(low) ? 'B787' : null)
        || (/777|772|773/i.test(low) ? 'B777' : null)
        || (/747|744|748/i.test(low) ? 'B747' : null)
        || (/767/i.test(low) ? 'B767' : null)
        || (/757/i.test(low) ? 'B757' : null)
        || (/a220|cs300|cs100/i.test(low) ? 'A220' : null)
        || (/a320|a321|a319|a318|a20n|a21n/i.test(low) ? 'A320' : null)
        || (/a330|a340|a332|a333/i.test(low) ? 'A330/340' : null)
        || (/a350/i.test(low) ? 'A350' : null)
        || (/a380/i.test(low) ? 'A380' : null)
        || (/md-?11/i.test(low) ? 'MD-11' : null)
        || (/q400|dh8|dh4|dash8/i.test(low) ? 'DASH-8' : null)
        || (/e195|e190|e175|e170|erj19|erj17|embraer|lineage/i.test(low) ? 'E-JET' : null)
        || (/crj|atr/i.test(low) ? 'CRJ/ATR' : null);

      const requiredRepo = pack.targetRepo || (pack.targetMap && famHit ? pack.targetMap[famHit] : null);
      if (!requiredRepo) return null;
      const baseEntry = baseAircraftCatalog[requiredRepo] || baseAircraftList.find(b => b.repo === requiredRepo);
      if (!baseEntry) return null;

      const picked = matchVariantModel(
        variantKey,
        baseEntry.modelXmlCandidates || (baseEntry.modelXmlPath ? [baseEntry.modelXmlPath] : []),
        baseEntry.acPaths || [baseEntry.acPath]
      );
      return {
        base: {
          ...baseEntry,
          modelXmlPath: picked.modelXmlPath || baseEntry.modelXmlPath,
          acPath: picked.primary || baseEntry.acPath,
          acPaths: picked.ordered.length > 0 ? picked.ordered : baseEntry.acPaths
        },
        fam: famHit || pack.fam || baseEntry.fam,
        variantKey
      };
    };

    for (let i = 0; i < xmlFiles.length; i += 14) {
      const batch = xmlFiles.slice(i, i + 14);
      await Promise.all(batch.map(async (xmlPath) => {
        try {
          const xmlTxt = await fetchTextCached(ghRawUrl(pack.repo, branch, xmlPath));
          const nameM = xmlTxt.match(/<name[^>]*>([^<]+)<\/name>/i);
          const rawName = nameM ? nameM[1].trim() : xmlPath.split('/').pop().replace(/\.xml$/i, '');
          const { resolvedTexPaths, texSlots } = parseLiveryXmlTextures(xmlTxt, xmlPath, findBestPackTex);
          if (resolvedTexPaths.length === 0) return;

          const target = findBaseFor(`${xmlPath} ${rawName}`, pack.fam);
          if (!target) return;
          const primaryTex = texSlots.fuselage || resolvedTexPaths[0];

          results.push(tagLiveryWithAirlineHookup({
            id: `packxml:${pack.repo}:${xmlPath}`,
            source: `FSLS Studio LDB (${packShort})`,
            host: 'github',
            isLiveryPack: true,
            hasXmlLivery: true,
            repo: pack.repo,
            branch,
            repoKey,
            baseRepo: target.base.repo,
            baseBranch: target.base.branch,
            baseRepoKey: target.base.repoKey,
            modelXmlPath: target.base.modelXmlPath,
            variantKey: target.variantKey,
            fam: target.fam,
            folder: target.variantKey || target.base.folder,
            airlineFolder: rawName,
            acPath: target.base.acPath,
            acPaths: target.base.acPaths,
            texPath: primaryTex,
            texPaths: [primaryTex, ...resolvedTexPaths.filter(p => p !== primaryTex)],
            texSlots,
            label: `${target.variantKey || target.base.folder} (${packShort}) — ${rawName}`
          }));
        } catch (_) {}
      }));
    }

    const covered = new Set(results.flatMap(r => r.texPaths || []));
    const byLogicalKey = new Map();
    for (const imgPath of imgFiles) {
      if (covered.has(imgPath)) continue;
      if (/[-_](engine|engines|wing|wings|tail|nacelle|prop|gear)\.(png|jpg|jpeg|rgb|dds)$/i.test(imgPath)) continue;
      const key = imgPath.toLowerCase().replace(/(?:^|\/|[_-])(1024|2048|4096)(?=\/|[_-]|$)/g, '_res');
      const prev = byLogicalKey.get(key);
      if (!prev || resRank(imgPath) > resRank(prev)) byLogicalKey.set(key, imgPath);
    }

    for (const imgPath of byLogicalKey.values()) {
      const target = findBaseFor(imgPath, pack.fam);
      if (!target) continue;
      const cleanName = imgPath.split('/').pop().replace(/\.(png|jpg|jpeg|rgb|dds)$/i, '');
      results.push(tagLiveryWithAirlineHookup({
        id: `packimg:${pack.repo}:${imgPath}`,
        source: `FSLS Studio LDB (${packShort})`,
        host: 'github',
        isLiveryPack: true,
        repo: pack.repo,
        branch,
        repoKey,
        baseRepo: target.base.repo,
        baseBranch: target.base.branch,
        baseRepoKey: target.base.repoKey,
        modelXmlPath: target.base.modelXmlPath,
        variantKey: target.variantKey,
        fam: target.fam,
        folder: target.variantKey || target.base.folder,
        airlineFolder: cleanName,
        acPath: target.base.acPath,
        acPaths: target.base.acPaths,
        texPath: imgPath,
        texPaths: [imgPath],
        texSlots: { fuselage: imgPath },
        label: `${target.variantKey || target.base.folder} (${packShort}) — ${cleanName}`
      }));
    }

    return results;
  }

  async function indexAllRepositories(forceRefresh = false, onProgress = null) {
    if (indexPromise && !forceRefresh) return indexPromise;
    if (forceRefresh) {
      indexComplete = false;
      fastReadyPromise = null;
    }

    let resolveFastReady = () => {};
    fastReadyPromise = new Promise((res) => { resolveFastReady = res; });

    indexPromise = (async () => {
      try {
        if (!forceRefresh) {
          const cached = await readCachedIndex();
          if (cached && Array.isArray(cached.liveries) && (Date.now() - cached.ts) < INDEX_CACHE_TTL_MS && cached.liveries.length > 0) {
            if (cached.repoFiles) Object.assign(repoFileStore, cached.repoFiles);
            if (cached.baseCatalog) Object.assign(baseAircraftCatalog, cached.baseCatalog);
            liveriesList = cached.liveries.map(tagLiveryWithAirlineHookup);
            indexReady = true;
            indexComplete = true;
            if (typeof onProgress === 'function') onProgress({ ready: true, complete: true, count: liveriesList.length });
            resolveFastReady();
            return liveriesList;
          }
        }
      } catch (_) {}

      const seenIds = new Set();
      const liveries = [];
      const addLivery = (item) => {
        if (!item || !item.id || seenIds.has(item.id)) return;
        seenIds.add(item.id);
        liveries.push(item);
      };

      const publish = (ready, complete = false) => {
        liveriesList = liveries.slice();
        if (ready) indexReady = true;
        if (complete) indexComplete = true;
        if (typeof onProgress === 'function') onProgress({ ready: indexReady, complete: indexComplete, count: liveriesList.length });
      };

      // Phase 1A: Priority modern aircraft + top 3 livery packs (unblocks caller fast!)
      const priorityRepos = FG_GITHUB_REPOS.filter(r => r.priority);
      const secondaryRepos = FG_GITHUB_REPOS.filter(r => !r.priority);

      for (let i = 0; i < priorityRepos.length; i += 3) {
        const batch = priorityRepos.slice(i, i + 3);
        const batchRes = await Promise.all(batch.map(e => indexGithubFlightGearRepo(e).catch(() => [])));
        batchRes.forEach(arr => arr.forEach(addLivery));
      }
      for (const pack of FG_LIVERY_PACKS.slice(0, 3)) {
        const packItems = await indexLiveryPackRepo(pack, liveries).catch(() => []);
        packItems.forEach(addLivery);
      }
      publish(true, false);
      resolveFastReady();

      // Phase 1B: Secondary aircraft repos in background
      for (let i = 0; i < secondaryRepos.length; i += 4) {
        const batch = secondaryRepos.slice(i, i + 4);
        const batchRes = await Promise.all(batch.map(e => indexGithubFlightGearRepo(e).catch(() => [])));
        batchRes.forEach(arr => arr.forEach(addLivery));
        publish(true, false);
      }

      // Phase 1C: Remaining livery packs
      for (const pack of FG_LIVERY_PACKS) {
        const packItems = await indexLiveryPackRepo(pack, liveries).catch(() => []);
        packItems.forEach(addLivery);
      }
      publish(true, false);

      // Phase 2: Archive AI aircraft fallback liveries (GitLab)
      try {
        const aiDirs = await fetchFgTree('AI/Aircraft');
        const aircraftFolders = aiDirs.filter(d => d.type === 'tree' && classifyFgFolder(d.name));
        for (let i = 0; i < aircraftFolders.length; i += 8) {
          const batch = aircraftFolders.slice(i, i + 8);
          await Promise.all(batch.map(async (dir) => {
            const fam = classifyFgFolder(dir.name);
            if (!fam) return;
            try {
              const files = await fetchFgTree(dir.path);
              let acFiles = files.filter(f => f.type === 'blob' && /\.ac$/i.test(f.name) && !/shadow|light/i.test(f.name));
              if (acFiles.length === 0) {
                const modelsSub = files.find(f => f.type === 'tree' && /^models$/i.test(f.name));
                if (modelsSub) {
                  const mFiles = await fetchFgTree(modelsSub.path);
                  acFiles = mFiles.filter(f => f.type === 'blob' && /\.ac$/i.test(f.name) && !/shadow|light/i.test(f.name));
                }
              }
              if (acFiles.length === 0) return;
              const acPaths = acFiles.map(f => f.path);
              const texDir = files.find(f => f.type === 'tree' && /^textures$/i.test(f.name));
              if (texDir) {
                const sub = await fetchFgTree(texDir.path);
                sub.filter(s => s.type === 'tree').forEach(ad => {
                  addLivery(tagLiveryWithAirlineHookup({
                    id: `fg:${dir.name}:${ad.name}`,
                    source: 'FSLS Studio LDB Archive',
                    host: 'gitlab',
                    fam,
                    folder: dir.name,
                    airlineFolder: ad.name,
                    acPath: acPaths[0],
                    acPaths,
                    texDirPath: ad.path,
                    label: `${dir.name} — ${ad.name}`
                  }));
                });
                sub.filter(s =>
                  s.type === 'blob' &&
                  /\.(png|jpg|jpeg|rgb|dds)$/i.test(s.name) &&
                  !/lightmap|night|bump|normal|lit|shadow|blank|default|white/i.test(s.name)
                ).forEach(tf => {
                  const cleanAirline = tf.name
                    .replace(/\.(png|jpg|jpeg|rgb|dds)$/i, '')
                    .replace(/^(73m|7m8|738|737|789|788|773|772|320|321|319|332|333|359|388|dh4|dh8|q400|e75|e90|e95|cr7|cr9)[-_]/i, '');
                  addLivery(tagLiveryWithAirlineHookup({
                    id: `fgfile:${dir.name}:${tf.name}`,
                    source: 'FSLS Studio LDB Archive',
                    host: 'gitlab',
                    fam,
                    folder: dir.name,
                    airlineFolder: cleanAirline,
                    acPath: acPaths[0],
                    acPaths,
                    fgTexFilePath: tf.path,
                    label: `${dir.name} — ${cleanAirline}`
                  }));
                });
              }
            } catch (_) {}
          }));
          publish(true, false);
        }
      } catch (_) {}

      publish(true, true);
      resolveFastReady();
      if (liveriesList.length > 0 && Date.now() > githubRateLimitedUntil) {
        writeCachedIndex({ ts: Date.now(), liveries: liveriesList, repoFiles: repoFileStore, baseCatalog: baseAircraftCatalog });
      }
      return liveriesList;
    })();

    return indexPromise;
  }

  // =========================================================================
  // 9. TOP-TIER LIVERY MATCHING & SCORING (ICAO / IATA / VARIANT AWARE)
  // =========================================================================
  function findLiveries(query = {}) {
    const airline = resolveAirline(query.airline || query.callsign || query.icao || query.iata);
    const tc = resolveTypecode(query.typecode || query.fam);
    const preferredFam = query.fam || tc.fam || null;
    const preferredVariant = query.variantKey || tc.variantKey || null;
    const strictModern = query.strictModern !== false;

    if (!airline && !preferredFam && !preferredVariant) return liveriesList.slice();
    if (!airline) {
      return liveriesList.filter(it =>
        (!preferredFam || it.fam === preferredFam) &&
        (!preferredVariant || it.variantKey === preferredVariant)
      );
    }

    const famTarget = preferredFam || airline.defaultFam;
    const operated = Array.isArray(airline.operatedFams) ? airline.operatedFams : [airline.defaultFam];
    const icaoLow = airline.icao.toLowerCase();
    const iataLow = (airline.iata || '').toLowerCase();
    const operatedScored = [];
    const otherScored = [];

    for (const it of liveriesList) {
      const afLow = (it.airlineFolder || '').toLowerCase().trim();
      const hay = `${afLow} ${(it.label || '').toLowerCase()} ${(it.repo || '').toLowerCase()} ${(it.texPath || '').toLowerCase()} ${(it.variantKey || '').toLowerCase()}`;

      const hookupMatch = (it.airlineIcao && it.airlineIcao === airline.icao) || (iataLow && it.airlineIata && it.airlineIata.toLowerCase() === iataLow);
      const exactIcao = afLow === icaoLow || matchesAirlineToken(afLow, icaoLow);
      const safeIata = iataLow.length === 2 && (afLow === iataLow || new RegExp(`(^|[_\\-\\s])${iataLow}([_\\-\\s]|$)`, 'i').test(afLow));
      const matchedToken = hookupMatch || exactIcao || safeIata || airline.tokens.some(t => matchesAirlineToken(afLow, t));
      if (!matchedToken || (it.airlineIcao && it.airlineIcao !== airline.icao)) continue;
      if (preferredFam && it.fam !== preferredFam) continue;

      // Enforce newest 2017+ Air Canada & 2018+ WestJet liveries in strictModern mode
      if (strictModern && airline.icao === 'ACA') {
        const isLegacyAca = it.host === 'gitlab'
          || /bombbird|c-cjvt|c-ftj|c-ghp|c-fiu|c-gfa|toothpaste|ice|200[0-9]|201[0-6]|old|oc|classic|retro|fgmembers\/767|fgmembers\/777|fgmembers\/787-8/i.test(hay);
        if (isLegacyAca) continue;
      }
      if (strictModern && airline.icao === 'WJA') {
        const isModernWja = it.host === 'github' && (
          it.fam === 'B737-MAX' ||
          it.fam === 'B787' ||
          /201[89]|202[0-9]|new|nc|maple|leaf|modern|current/i.test(hay)
        ) && !/old|oc|retro|classic|200[0-9]|201[0-7]|737-300|737-700|c-fws/i.test(hay);
        if (!isModernWja) continue;
      }

      const isOperated = operated.includes(it.fam);
      let score = exactIcao ? 105 : (hookupMatch ? 95 : (safeIata ? 82 : 72));
      if (preferredVariant && it.variantKey === preferredVariant) score += 120;
      if (it.fam === famTarget) score += 90;
      else if (isOperated) score += 45;
      if (it.host === 'github') score += 75;
      if (it.isLiveryPack) score += 32;
      if (it.hasXmlLivery) score += 28;
      if (it.variantKey) score += 16;
      if (/202[0-9]|201[89]|new|nc|modern|current|max|neo|e2|leaf|maple/i.test(hay)) score += 36;
      if (/old|retro|vintage|classic|oc|legacy|199[0-9]|200[0-9]|cargo|freighter|house|blank|white|paintkit/i.test(hay)) score -= 60;

      if (airline.icao === 'ACA') {
        if (/pilot2938|a320-family-liveries|737-max|cseries|787-family|b737800-liveries/i.test(hay)) score += 110;
        if (/201[789]|202[0-9]|new|nc|black|mask|787-9|max|a220/i.test(hay)) score += 90;
        if (/bombbird|c-cjvt|c-ftj|c-ghp|c-fiu|c-gfa|toothpaste|ice|200[0-9]|201[0-6]|old|oc|classic|retro/i.test(hay)) score -= 220;
      } else if (airline.icao === 'WJA') {
        if (/737-max|787-family|pilot2938/i.test(hay)) score += 110;
        if (/201[89]|202[0-9]|new|nc|maple|leaf|max|787-9/i.test(hay)) score += 95;
        if (/737-300|737-700|737-next-generation|200[0-9]|201[0-7]|old|oc|classic|retro|c-fws/i.test(hay)) score -= 200;
      } else if (airline.icao === 'POE') {
        if (/q400|dh8|dh4|dash8|e195|e190|porter/i.test(hay)) score += 80;
      }

      if (isOperated) operatedScored.push({ it, score });
      else otherScored.push({ it, score });
    }

    operatedScored.sort((a, b) => b.score - a.score);
    otherScored.sort((a, b) => b.score - a.score);
    return operatedScored.length > 0 ? operatedScored.map(x => x.it) : otherScored.map(x => x.it);
  }

  // =========================================================================
  // 10. AC3D PARSER, XML ASSEMBLER, TEXTURE DECODERS & GLB COMPILER
  // =========================================================================
  function parseAc3dText(acText, rootTransform = null) {
    const lines = acText.split(/\r?\n/);
    const materials = [];
    const objects = [];
    const stack = [];
    let cur = null;

    const mulMat3 = (a, b) => [
      a[0]*b[0]+a[1]*b[3]+a[2]*b[6], a[0]*b[1]+a[1]*b[4]+a[2]*b[7], a[0]*b[2]+a[1]*b[5]+a[2]*b[8],
      a[3]*b[0]+a[4]*b[3]+a[5]*b[6], a[3]*b[1]+a[4]*b[4]+a[5]*b[7], a[3]*b[2]+a[4]*b[5]+a[5]*b[8],
      a[6]*b[0]+a[7]*b[3]+a[8]*b[6], a[6]*b[1]+a[7]*b[4]+a[8]*b[7], a[6]*b[2]+a[7]*b[5]+a[8]*b[8]
    ];
    const applyMat3 = (m, v) => [
      m[0]*v[0]+m[1]*v[1]+m[2]*v[2],
      m[3]*v[0]+m[4]*v[1]+m[5]*v[2],
      m[6]*v[0]+m[7]*v[1]+m[8]*v[2]
    ];
    const detMat3 = (m) =>
      m[0]*(m[4]*m[8]-m[5]*m[7]) - m[1]*(m[3]*m[8]-m[5]*m[6]) + m[2]*(m[3]*m[7]-m[4]*m[6]);

    const baseLoc = rootTransform?.loc ? rootTransform.loc.slice() : [0, 0, 0];
    const baseRot = rootTransform?.rot ? rootTransform.rot.slice() : [1,0,0, 0,1,0, 0,0,1];

    const popFinishedParents = () => {
      while (stack.length > 0 && stack[stack.length - 1].remKids <= 0) stack.pop();
      cur = stack.length > 0 ? stack[stack.length - 1] : null;
    };

    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i].trim();
      if (!ln) continue;
      if (ln.startsWith('MATERIAL ')) {
        const rgbM = ln.match(/rgb\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)/);
        const transM = ln.match(/trans\s+([\d.eE+-]+)/);
        const rgb = rgbM ? [parseFloat(rgbM[1]), parseFloat(rgbM[2]), parseFloat(rgbM[3])] : [0.85, 0.87, 0.90];
        const transVal = transM ? parseFloat(transM[1]) : 0;
        materials.push({ rgba: [rgb[0], rgb[1], rgb[2], transVal >= 0.98 ? 1.0 : Math.max(0.12, 1.0 - transVal)] });
      } else if (ln.startsWith('OBJECT ')) {
        const parent = stack.length > 0 ? stack[stack.length - 1] : null;
        if (parent) parent.remKids--;
        cur = {
          type: ln.slice(7).trim(),
          name: '',
          fullPath: parent ? parent.fullPath : '',
          texture: '',
          texrep: [1, 1],
          texoff: [0, 0],
          worldLoc: parent ? parent.worldLoc.slice() : baseLoc.slice(),
          worldRot: parent ? parent.worldRot.slice() : baseRot.slice(),
          verts: [],
          tris: [],
          matIndex: 0,
          remKids: 0
        };
        stack.push(cur);
        if (cur.type === 'poly') objects.push(cur);
      } else if (ln.startsWith('name ') && cur) {
        cur.name = ln.slice(5).replace(/^"|"$/g, '');
        const parent = stack.length >= 2 ? stack[stack.length - 2] : null;
        cur.fullPath = parent && parent.fullPath ? `${parent.fullPath}/${cur.name}` : cur.name;
      } else if (ln.startsWith('texture ') && cur) {
        cur.texture = ln.slice(8).replace(/^"|"$/g, '');
      } else if (ln.startsWith('texrep ') && cur) {
        const p = ln.split(/\s+/).slice(1).map(Number);
        if (p.length >= 2) cur.texrep = [p[0] || 1, p[1] || 1];
      } else if (ln.startsWith('texoff ') && cur) {
        const p = ln.split(/\s+/).slice(1).map(Number);
        if (p.length >= 2) cur.texoff = [p[0] || 0, p[1] || 0];
      } else if (ln.startsWith('rot ') && cur) {
        const p = ln.split(/\s+/).slice(1).map(Number);
        if (p.length >= 9) {
          const parent = stack.length >= 2 ? stack[stack.length - 2] : null;
          cur.worldRot = mulMat3(parent ? parent.worldRot : baseRot, p.slice(0, 9));
        }
      } else if (ln.startsWith('loc ') && cur) {
        const p = ln.split(/\s+/).slice(1).map(Number);
        if (p.length >= 3) {
          const parent = stack.length >= 2 ? stack[stack.length - 2] : null;
          const rp = applyMat3(parent ? parent.worldRot : baseRot, p);
          cur.worldLoc[0] += rp[0]; cur.worldLoc[1] += rp[1]; cur.worldLoc[2] += rp[2];
        }
      } else if (ln.startsWith('numvert ') && cur) {
        const n = parseInt(ln.split(/\s+/)[1], 10) || 0;
        for (let k = 0; k < n && i + 1 < lines.length; k++) {
          i++;
          const v = lines[i].trim().split(/\s+/).map(Number);
          if (v.length >= 3) {
            const rv = applyMat3(cur.worldRot, v);
            cur.verts.push([rv[0] + cur.worldLoc[0], rv[1] + cur.worldLoc[1], rv[2] + cur.worldLoc[2]]);
          }
        }
      } else if (ln.startsWith('SURF ') && cur) {
        cur.surfFlags = parseInt(ln.split(/\s+/)[1], 16) || 0;
      } else if (ln.startsWith('mat ') && cur) {
        cur.matIndex = parseInt(ln.split(/\s+/)[1], 10) || 0;
      } else if (ln.startsWith('refs ') && cur) {
        const n = parseInt(ln.split(/\s+/)[1], 10) || 0;
        const isPolygon = ((cur.surfFlags || 0) & 0x0F) === 0;
        const poly = [];
        for (let k = 0; k < n && i + 1 < lines.length; k++) {
          i++;
          const r = lines[i].trim().split(/\s+/);
          const u = (parseFloat(r[1]) || 0) * cur.texrep[0] + cur.texoff[0];
          const v = 1.0 - ((parseFloat(r[2]) || 0) * cur.texrep[1] + cur.texoff[1]);
          poly.push({ vi: parseInt(r[0], 10), u, v });
        }
        if (isPolygon && poly.length >= 3) {
          const flipLocal = detMat3(cur.worldRot) < 0;
          for (let k = 1; k + 1 < poly.length; k++) {
            if (flipLocal) cur.tris.push({ a: poly[0], b: poly[k + 1], c: poly[k], mat: cur.matIndex });
            else cur.tris.push({ a: poly[0], b: poly[k], c: poly[k + 1], mat: cur.matIndex });
          }
        }
      } else if (ln.startsWith('kids ') && cur) {
        cur.remKids = parseInt(ln.split(/\s+/)[1], 10) || 0;
        if (cur.remKids <= 0) popFinishedParents();
      }
    }
    return { objects, materials };
  }

  function fgOffsetToAc3dTransform(xmlBlock, parentXform = null) {
    const readTag = (tag) => {
      const m = xmlBlock.match(new RegExp(`<${tag}[^>]*>([\\d.eE+-]+)<\\/${tag}>`, 'i'));
      return m ? (parseFloat(m[1]) || 0) : 0;
    };
    const xm = readTag('x-m'), ym = readTag('y-m'), zm = readTag('z-m');
    const hdg = readTag('heading-deg') * Math.PI / 180;
    const pitch = readTag('pitch-deg') * Math.PI / 180;
    const roll = readTag('roll-deg') * Math.PI / 180;
    const ch = Math.cos(-hdg), sh = Math.sin(-hdg);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const localRot = [
      ch*cp,  -ch*sp*cr + sh*sr,  ch*sp*sr + sh*cr,
      sp,      cp*cr,            -cp*sr,
      -sh*cp,  sh*sp*cr + ch*sr, -sh*sp*sr + ch*cr
    ];
    const localLoc = [xm, zm, ym];
    if (!parentXform) return { loc: localLoc, rot: localRot };
    const pRot = parentXform.rot, pLoc = parentXform.loc;
    const rx = pRot[0]*localLoc[0] + pRot[1]*localLoc[1] + pRot[2]*localLoc[2];
    const ry = pRot[3]*localLoc[0] + pRot[4]*localLoc[1] + pRot[5]*localLoc[2];
    const rz = pRot[6]*localLoc[0] + pRot[7]*localLoc[1] + pRot[8]*localLoc[2];
    const combRot = [
      pRot[0]*localRot[0]+pRot[1]*localRot[3]+pRot[2]*localRot[6], pRot[0]*localRot[1]+pRot[1]*localRot[4]+pRot[2]*localRot[7], pRot[0]*localRot[2]+pRot[1]*localRot[5]+pRot[2]*localRot[8],
      pRot[3]*localRot[0]+pRot[4]*localRot[3]+pRot[5]*localRot[6], pRot[3]*localRot[1]+pRot[4]*localRot[4]+pRot[5]*localRot[7], pRot[3]*localRot[2]+pRot[4]*localRot[5]+pRot[5]*localRot[8],
      pRot[6]*localRot[0]+pRot[7]*localRot[3]+pRot[8]*localRot[6], pRot[6]*localRot[1]+pRot[7]*localRot[4]+pRot[8]*localRot[7], pRot[6]*localRot[2]+pRot[7]*localRot[5]+pRot[8]*localRot[8]
    ];
    return { loc: [pLoc[0] + rx, pLoc[1] + ry, pLoc[2] + rz], rot: combRot };
  }

  async function assembleFlightGearGithubModel(item) {
    const modelRepo = item.baseRepo || item.repo;
    const modelBranch = item.baseBranch || item.branch;
    const allFiles = repoFileStore[item.baseRepoKey] || repoFileStore[`${modelRepo}@${modelBranch}`] || getRepoFiles(item);
    const visitedXml = new Set();
    const acJobs = [];
    const hiddenSelectObjects = new Set();
    const liveryTargetObjects = new Map();

    const vLow = (item.variantKey || '').toLowerCase();
    let chosenEngineFamily = /iae/.test(vLow) ? 'iae'
      : /pw/.test(vLow) ? 'pw'
      : /leap|max/.test(vLow) ? 'leap'
      : /cfm/.test(vLow) ? 'cfm' : null;

    function parseXmlDirectives(xmlTxt) {
      const animBlocks = Array.from(xmlTxt.matchAll(/<animation\b[^>]*>([\s\S]*?)<\/animation>/gi));
      for (const ab of animBlocks) {
        const blk = ab[1];
        const typeM = blk.match(/<type[^>]*>([^<]+)<\/type>/i);
        if (!typeM) continue;
        const aType = typeM[1].trim().toLowerCase();
        const objNames = Array.from(blk.matchAll(/<object-name[^>]*>([^<]+)<\/object-name>/gi)).map(x => x[1].trim().toLowerCase());
        if (objNames.length === 0) continue;

        if (aType === 'material') {
          const propBase = (blk.match(/<property-base[^>]*>([^<]+)<\/property-base>/i)?.[1] || '').toLowerCase();
          const texProp = (blk.match(/<texture-prop[^>]*>([^<]+)<\/texture-prop>/i)?.[1] || '').toLowerCase();
          if (/livery/.test(propBase) || /livery|texture/.test(texProp)) {
            let slot = 'fuselage';
            if (/engine|nacelle|fan/.test(`${propBase} ${texProp}`)) slot = 'engine';
            else if (/wing|sharklet|winglet/.test(`${propBase} ${texProp}`)) slot = 'wing';
            else if (/tail|fin|vstab/.test(`${propBase} ${texProp}`)) slot = 'tail';
            objNames.forEach(on => { if (!liveryTargetObjects.has(on)) liveryTargetObjects.set(on, slot); });
          }
        } else if (aType === 'select') {
          const condM = blk.match(/<condition\b[^>]*>([\s\S]*?)<\/condition>/i);
          const condTxt = condM ? condM[1].toLowerCase() : '';
          if (condTxt && FG_ADDON_COND_RE.test(condTxt) && !/<not\b/i.test(condTxt)) {
            objNames.forEach(on => { if (!CORE_AIRFRAME_RE.test(on)) hiddenSelectObjects.add(on); });
          }
        }
      }
    }

    async function walkXml(xmlPath, parentXform, depth = 0) {
      if (!xmlPath || depth > 4 || visitedXml.has(xmlPath)) return;
      visitedXml.add(xmlPath);
      let xmlTxt = '';
      try { xmlTxt = await fetchTextCached(ghRawUrl(modelRepo, modelBranch, xmlPath)); } catch (_) { return; }
      parseXmlDirectives(xmlTxt);

      const withoutModels = xmlTxt.replace(/<model\b[\s\S]*?<\/model>/gi, '');
      const rootPathM = withoutModels.match(/<path[^>]*>([^<]+)<\/path>/i);
      if (rootPathM) {
        const pRaw = rootPathM[1].trim();
        if (/\.ac$/i.test(pRaw) && !FG_ADDON_PATH_RE.test(pRaw)) {
          const hit = findFileInTree(allFiles, pRaw, xmlPath);
          if (hit) acJobs.push({ acPath: hit, xform: parentXform });
        }
      }

      const modelBlocks = Array.from(xmlTxt.matchAll(/<model\b[^>]*>([\s\S]*?)<\/model>/gi));
      for (const mb of modelBlocks) {
        const block = mb[1];
        const subName = (block.match(/<name[^>]*>([^<]+)<\/name>/i)?.[1] || '').trim();
        const pm = block.match(/<path[^>]*>([^<]+)<\/path>/i);
        if (!pm) continue;
        const subRaw = pm[1].trim();
        if (!subRaw || FG_ADDON_PATH_RE.test(`${subName} ${subRaw}`)) continue;
        const condM = block.match(/<condition\b[^>]*>([\s\S]*?)<\/condition>/i);
        if (condM && FG_ADDON_COND_RE.test(condM[1]) && !/<not\b/i.test(condM[1])) continue;

        const engMakerM = `${subName} ${subRaw}`.match(/\b(cfm56|cfm|iae|v2500|pw1100|pw4000|pw|ge90|genx|cf6|trent|rr|leap)\b/i);
        if (engMakerM) {
          const famKey = engMakerM[1].toLowerCase().replace(/56|2500|1100|4000|90|6/g, '');
          if (!chosenEngineFamily) chosenEngineFamily = famKey;
          else if (chosenEngineFamily !== famKey) continue;
        }

        const childXform = fgOffsetToAc3dTransform(block, parentXform);
        const hit = findFileInTree(allFiles, subRaw, xmlPath);
        if (!hit) continue;
        if (/\.ac$/i.test(hit)) acJobs.push({ acPath: hit, xform: childXform });
        else if (/\.xml$/i.test(hit)) await walkXml(hit, childXform, depth + 1);
      }
    }

    if (item.modelXmlPath) await walkXml(item.modelXmlPath, null, 0);
    if (acJobs.length === 0 && item.acPath) acJobs.push({ acPath: item.acPath, xform: null });

    acJobs.sort((a, b) => {
      const prio = (p) => {
        const low = (p || '').toLowerCase();
        if (/fuse|body|737|787|777|747|757|767|a320|a330|a350|a380|a220|q400|dhc8|e19|crj|atr|md11/i.test(low)) return 3;
        if (/wing|tail|vstab|hstab|engine|nacelle|gear/i.test(low)) return 2;
        return 1;
      };
      return prio(b.acPath) - prio(a.acPath);
    });

    const mergedObjects = [];
    const mergedMaterials = [];
    const loadedAcPaths = new Set();

    for (const job of acJobs.slice(0, 64)) {
      const dedupKey = `${job.acPath}@${job.xform ? job.xform.loc.map(n => n.toFixed(2)).join(',') : '0'}`;
      if (loadedAcPaths.has(dedupKey)) continue;
      loadedAcPaths.add(dedupKey);
      try {
        const acText = await fetchTextCached(ghRawUrl(modelRepo, modelBranch, job.acPath));
        const p = parseAc3dText(acText, job.xform);
        const matOffset = mergedMaterials.length;
        mergedMaterials.push(...p.materials);
        p.objects.forEach(o => {
          o.tris.forEach(t => { t.mat += matOffset; });
          mergedObjects.push(o);
        });
      } catch (_) {}
    }

    return { objects: mergedObjects, materials: mergedMaterials, hiddenSelectObjects, liveryTargetObjects };
  }

  function sanitizeAirframeObjects(objs, materials, hiddenSelectObjects = null) {
    const isGlassTag = (tag) => /glass|windshield|window|canopy/i.test(tag);
    const stage1 = objs.filter(o => {
      if (!o.verts || o.verts.length < 3 || !o.tris || o.tris.length === 0) return false;
      const nLow = (o.name || '').toLowerCase();
      const tag = `${o.fullPath} ${o.name} ${o.texture}`;
      const isCore = CORE_AIRFRAME_RE.test(o.name || '') || CORE_AIRFRAME_RE.test(o.fullPath || '');
      if (!isCore && hiddenSelectObjects && hiddenSelectObjects.has(nLow)) return false;
      if (!isCore && FG_ADDON_OBJ_RE.test(tag)) return false;
      if (!isCore && !isGlassTag(tag) && o.tris.length < 48) {
        const firstMat = materials[o.tris[0]?.mat];
        if (firstMat && firstMat.rgba && firstMat.rgba[3] < 0.55) return false;
      }
      return true;
    });

    if (stage1.length <= 2) return stage1;
    const stats = stage1.map(o => {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < o.verts.length; i++) {
        const p = o.verts[i];
        if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
        if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
        if (p[2] < z0) z0 = p[2]; if (p[2] > z1) z1 = p[2];
      }
      return {
        o, x0, x1, y0, y1, z0, z1,
        dx: x1 - x0, dy: y1 - y0, dz: z1 - z0,
        cx: (x0 + x1) * 0.5, cy: (y0 + y1) * 0.5, cz: (z0 + z1) * 0.5,
        isCore: CORE_AIRFRAME_RE.test(o.name || '') || CORE_AIRFRAME_RE.test(o.fullPath || '')
      };
    });

    const sortedByTris = stats.slice().sort((a, b) => b.o.tris.length - a.o.tris.length);
    const coreSlice = sortedByTris.slice(0, Math.max(1, Math.ceil(sortedByTris.length * 0.35)));
    let cMinX = Infinity, cMaxX = -Infinity, cMinY = Infinity, cMaxY = -Infinity, cMinZ = Infinity, cMaxZ = -Infinity;
    coreSlice.forEach(s => {
      if (s.x0 < cMinX) cMinX = s.x0; if (s.x1 > cMaxX) cMaxX = s.x1;
      if (s.y0 < cMinY) cMinY = s.y0; if (s.y1 > cMaxY) cMaxY = s.y1;
      if (s.z0 < cMinZ) cMinZ = s.z0; if (s.z1 > cMaxZ) cMaxZ = s.z1;
    });
    const coreSpan = Math.max(22, cMaxX - cMinX, cMaxZ - cMinZ);
    const coreCenter = [(cMinX + cMaxX) * 0.5, (cMinY + cMaxY) * 0.5, (cMinZ + cMaxZ) * 0.5];

    return stats.filter(s => {
      if (s.isCore) return true;
      const isFlatGroundQuad = s.dy < 0.08 && s.o.verts.length <= 24 && Math.max(s.dx, s.dz) > 4.0 && s.y1 <= cMinY + 0.8;
      if (isFlatGroundQuad) return false;
      const distFromCore = Math.hypot(s.cx - coreCenter[0], s.cy - coreCenter[1], s.cz - coreCenter[2]);
      if (distFromCore > coreSpan * 1.35 && s.o.tris.length < 160) return false;
      if (Math.max(s.dx, s.dy, s.dz) > coreSpan * 1.85 && s.o.tris.length < 120) return false;
      return true;
    }).map(s => s.o);
  }

  async function decodeDdsToPngBytes(arrayBuf) {
    const dv = new DataView(arrayBuf);
    if (dv.byteLength < 128 || dv.getUint32(0, true) !== 0x20534444) throw new Error('Invalid DDS');
    const height = dv.getUint32(12, true), width = dv.getUint32(16, true);
    if (!width || !height || width > 8192 || height > 8192) throw new Error('Bad DDS size');
    const pfFlags = dv.getUint32(80, true);
    const fourCC = String.fromCharCode(dv.getUint8(84), dv.getUint8(85), dv.getUint8(86), dv.getUint8(87));
    const rgba = new Uint8ClampedArray(width * height * 4);
    const offset = fourCC === 'DX10' ? 148 : 128;
    const unpack565 = (c) => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31];

    if (fourCC === 'DXT1' || fourCC === 'DXT3' || fourCC === 'DXT5') {
      const isDxt1 = fourCC === 'DXT1', isDxt3 = fourCC === 'DXT3', isDxt5 = fourCC === 'DXT5';
      const blockBytes = isDxt1 ? 8 : 16;
      const bw = Math.max(1, (width + 3) >> 2), bh = Math.max(1, (height + 3) >> 2);
      for (let by = 0; by < bh; by++) {
        for (let bx = 0; bx < bw; bx++) {
          const bo = offset + (by * bw + bx) * blockBytes;
          if (bo + blockBytes > dv.byteLength) continue;
          const alphas = new Uint8Array(16);
          if (isDxt1) alphas.fill(255);
          else if (isDxt3) {
            for (let i = 0; i < 8; i++) {
              const b = dv.getUint8(bo + i);
              alphas[i * 2] = (b & 0x0f) * 17;
              alphas[i * 2 + 1] = ((b >> 4) & 0x0f) * 17;
            }
          } else if (isDxt5) {
            const a0 = dv.getUint8(bo), a1 = dv.getUint8(bo + 1);
            const aLut = new Uint8Array(8);
            aLut[0] = a0; aLut[1] = a1;
            if (a0 > a1) {
              for (let i = 1; i <= 6; i++) aLut[i + 1] = Math.round(((7 - i) * a0 + i * a1) / 7);
            } else {
              for (let i = 1; i <= 4; i++) aLut[i + 1] = Math.round(((5 - i) * a0 + i * a1) / 5);
              aLut[6] = 0; aLut[7] = 255;
            }
            const bitsLo = dv.getUint32(bo + 2, true), bitsHi = dv.getUint16(bo + 6, true);
            for (let i = 0; i < 16; i++) {
              const bitPos = i * 3;
              const idx = bitPos <= 29 ? ((bitsLo >>> bitPos) & 7)
                : (bitPos === 30 ? (((bitsLo >>> 30) & 3) | ((bitsHi & 1) << 2))
                : ((bitsHi >>> (bitPos - 32)) & 7));
              alphas[i] = aLut[idx];
            }
          }
          const co = isDxt1 ? bo : bo + 8;
          const c0 = dv.getUint16(co, true), c1 = dv.getUint16(co + 2, true);
          const rgb0 = unpack565(c0), rgb1 = unpack565(c1);
          const cLut = [rgb0, rgb1, [0, 0, 0], [0, 0, 0]];
          if (c0 > c1 || !isDxt1) {
            cLut[2] = [(2 * rgb0[0] + rgb1[0]) / 3, (2 * rgb0[1] + rgb1[1]) / 3, (2 * rgb0[2] + rgb1[2]) / 3];
            cLut[3] = [(rgb0[0] + 2 * rgb1[0]) / 3, (rgb0[1] + 2 * rgb1[1]) / 3, (rgb0[2] + 2 * rgb1[2]) / 3];
          } else {
            cLut[2] = [(rgb0[0] + rgb1[0]) / 2, (rgb0[1] + rgb1[1]) / 2, (rgb0[2] + rgb1[2]) / 2];
          }
          const cBits = dv.getUint32(co + 4, true);
          for (let py = 0; py < 4; py++) {
            const y = by * 4 + py; if (y >= height) continue;
            const dstY = height - 1 - y;
            for (let px = 0; px < 4; px++) {
              const x = bx * 4 + px; if (x >= width) continue;
              const pi = py * 4 + px;
              const ci = (cBits >>> (pi * 2)) & 3;
              const dst = (dstY * width + x) * 4;
              rgba[dst] = cLut[ci][0]; rgba[dst + 1] = cLut[ci][1]; rgba[dst + 2] = cLut[ci][2];
              rgba[dst + 3] = (isDxt1 && c0 <= c1 && ci === 3) ? 0 : alphas[pi];
            }
          }
        }
      }
    } else if ((pfFlags & 0x40) !== 0) {
      const bpp = (dv.getUint32(88, true) || 32) / 8;
      const u8 = new Uint8Array(arrayBuf, offset);
      for (let y = 0; y < height; y++) {
        const dstY = height - 1 - y;
        for (let x = 0; x < width; x++) {
          const s = (y * width + x) * bpp, d = (dstY * width + x) * 4;
          rgba[d] = u8[s + 2] || 0; rgba[d + 1] = u8[s + 1] || 0; rgba[d + 2] = u8[s] || 0;
          rgba[d + 3] = bpp >= 4 ? (u8[s + 3] ?? 255) : 255;
        }
      }
    } else {
      throw new Error(`Unsupported DDS ${fourCC}`);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    canvas.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0);
    const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function decodeSgiRgbToPngBytes(arrayBuf) {
    const dv = new DataView(arrayBuf);
    if (dv.byteLength < 512 || dv.getUint16(0, false) !== 474) return new Uint8Array(arrayBuf);
    const storage = dv.getUint8(2), bpc = dv.getUint8(3) || 1;
    const width = dv.getUint16(6, false), height = dv.getUint16(8, false), zsize = dv.getUint16(10, false);
    const u8 = new Uint8Array(arrayBuf);
    const channels = Array.from({ length: Math.max(1, zsize) }, () => new Uint8Array(width * height));

    if (storage === 0) {
      const planeSize = width * height * bpc;
      for (let c = 0; c < zsize; c++) {
        const base = 512 + c * planeSize, dst = channels[c];
        for (let y = 0; y < height; y++) {
          const srcRow = base + y * width * bpc, dstRow = (height - 1 - y) * width;
          for (let x = 0; x < width; x++) dst[dstRow + x] = u8[srcRow + x * bpc] || 0;
        }
      }
    } else {
      for (let c = 0; c < zsize; c++) {
        const dst = channels[c];
        for (let y = 0; y < height; y++) {
          let ptr = dv.getUint32(512 + (c * height + y) * 4, false);
          const dstRow = (height - 1 - y) * width;
          let x = 0;
          while (x < width && ptr < u8.length) {
            const pixel = bpc === 2 ? dv.getUint16(ptr, false) : u8[ptr];
            ptr += bpc;
            const count = pixel & 0x7f;
            if (count === 0) break;
            if ((pixel & 0x80) !== 0) {
              for (let k = 0; k < count && x < width && ptr < u8.length; k++) { dst[dstRow + x++] = u8[ptr]; ptr += bpc; }
            } else {
              const val = ptr < u8.length ? u8[ptr] : 0;
              ptr += bpc;
              for (let k = 0; k < count && x < width; k++) dst[dstRow + x++] = val;
            }
          }
        }
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(width, height);
    const out = imgData.data;
    for (let i = 0; i < width * height; i++) {
      const o = i * 4;
      if (zsize <= 2) {
        const v = channels[0][i];
        out[o] = v; out[o + 1] = v; out[o + 2] = v; out[o + 3] = zsize === 2 ? channels[1][i] : 255;
      } else {
        out[o] = channels[0][i]; out[o + 1] = channels[1][i]; out[o + 2] = channels[2][i];
        out[o + 3] = zsize >= 4 ? channels[3][i] : 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function decodeTextureBuffer(buf, fileName) {
    if (!buf || buf.byteLength < 128) throw new Error('Empty texture');
    if (/\.dds$/i.test(fileName)) return { bytes: await decodeDdsToPngBytes(buf), mime: 'image/png' };
    if (/\.rgb$/i.test(fileName)) return { bytes: await decodeSgiRgbToPngBytes(buf), mime: 'image/png' };
    const u8 = new Uint8Array(buf);
    const isPng = u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47;
    const isJpg = u8[0] === 0xFF && u8[1] === 0xD8;
    if (!isPng && !isJpg) throw new Error('Unrecognized image format');
    return { bytes: u8, mime: isJpg ? 'image/jpeg' : 'image/png' };
  }

  function computeCanonicalLightAnchors(lenM, spanM, minY, maxY) {
    const halfL = lenM * 0.5, halfS = spanM * 0.5;
    return {
      portTip:      [ halfS * 0.96, 0.35, -halfL * 0.14],
      starboardTip: [-halfS * 0.96, 0.35, -halfL * 0.14],
      tailStrobe:   [ 0, Math.max(1.2, maxY * 0.55), -halfL * 0.96],
      topBeacon:    [ 0, Math.max(1.8, maxY * 0.42),  halfL * 0.08],
      bellyBeacon:  [ 0, Math.min(-1.2, minY * 0.65), -halfL * 0.04],
      noseLight:    [ 0, Math.min(-0.8, minY * 0.45),  halfL * 0.88]
    };
  }

  function packBucketsToGlb(primitiveSpecs, imageSpecs = [], generator = 'FSLS Studio LDB Engine', childNodes = [], wrapMode = 10497) {
    const pad4 = n => (4 - (n % 4)) % 4;
    const bufferViews = [], accessors = [], materials = [], meshes = [], nodes = [], animations = [], binChunks = [];
    let binOffset = 0;

    const appendPrimitives = (specList) => {
      const prims = [];
      specList.forEach(spec => {
        if (!spec.pos || spec.pos.length < 9) return;
        let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < spec.pos.length; i += 3) {
          const px = spec.pos[i], py = spec.pos[i + 1], pz = spec.pos[i + 2];
          if (px < minX) minX = px; if (px > maxX) maxX = px;
          if (py < minY) minY = py; if (py > maxY) maxY = py;
          if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
        }
        const posU8 = new Uint8Array(new Float32Array(spec.pos).buffer);
        const normU8 = new Uint8Array(new Float32Array(spec.norm).buffer);
        const uvU8 = new Uint8Array(new Float32Array(spec.uv).buffer);
        const vc = spec.pos.length / 3;

        const bvPos = bufferViews.length;
        bufferViews.push({ buffer: 0, byteOffset: binOffset, byteLength: posU8.byteLength, target: 34962 });
        binChunks.push(posU8); binOffset += posU8.byteLength + pad4(posU8.byteLength);

        const bvNorm = bufferViews.length;
        bufferViews.push({ buffer: 0, byteOffset: binOffset, byteLength: normU8.byteLength, target: 34962 });
        binChunks.push(normU8); binOffset += normU8.byteLength + pad4(normU8.byteLength);

        const bvUv = bufferViews.length;
        bufferViews.push({ buffer: 0, byteOffset: binOffset, byteLength: uvU8.byteLength, target: 34962 });
        binChunks.push(uvU8); binOffset += uvU8.byteLength + pad4(uvU8.byteLength);

        const accPos = accessors.length;
        accessors.push({ bufferView: bvPos, componentType: 5126, count: vc, type: 'VEC3', min: [minX, minY, minZ], max: [maxX, maxY, maxZ] });
        const accNorm = accessors.length;
        accessors.push({ bufferView: bvNorm, componentType: 5126, count: vc, type: 'VEC3' });
        const accUv = accessors.length;
        accessors.push({ bufferView: bvUv, componentType: 5126, count: vc, type: 'VEC2' });

        const matIdx = materials.length;
        materials.push(spec.material);
        prims.push({ attributes: { POSITION: accPos, NORMAL: accNorm, TEXCOORD_0: accUv }, material: matIdx });
      });
      return prims;
    };

    const rootPrims = appendPrimitives(primitiveSpecs);
    meshes.push({ primitives: rootPrims });
    const rootNode = { name: 'FSLS_AIRFRAME', mesh: 0 };
    nodes.push(rootNode);

    const childIndices = [], animChannels = [], animSamplers = [];
    childNodes.forEach((cn, idx) => {
      const cPrims = appendPrimitives(cn.specs || []);
      if (cPrims.length === 0) return;
      const meshIdx = meshes.length;
      meshes.push({ primitives: cPrims });
      const nodeIdx = nodes.length;
      const nodeDef = { name: cn.name || `FSLS_PART_${idx}`, mesh: meshIdx };
      if (Array.isArray(cn.translation)) nodeDef.translation = cn.translation;
      nodes.push(nodeDef);
      childIndices.push(nodeIdx);

      if (cn.animType === 'spinZ') {
        const period = cn.periodSec || 0.45;
        const dir = cn.direction || 1;
        const times = new Float32Array([0, period * 0.25, period * 0.5, period * 0.75, period]);
        const s45 = Math.SQRT1_2 * dir;
        const quats = new Float32Array([0,0,0,1, 0,0,s45,Math.SQRT1_2, 0,0,dir,0, 0,0,s45,-Math.SQRT1_2, 0,0,0,-1]);
        const tU8 = new Uint8Array(times.buffer), qU8 = new Uint8Array(quats.buffer);

        const bvT = bufferViews.length;
        bufferViews.push({ buffer: 0, byteOffset: binOffset, byteLength: tU8.byteLength });
        binChunks.push(tU8); binOffset += tU8.byteLength + pad4(tU8.byteLength);

        const bvQ = bufferViews.length;
        bufferViews.push({ buffer: 0, byteOffset: binOffset, byteLength: qU8.byteLength });
        binChunks.push(qU8); binOffset += qU8.byteLength + pad4(qU8.byteLength);

        const accT = accessors.length;
        accessors.push({ bufferView: bvT, componentType: 5126, count: 5, type: 'SCALAR', min: [0], max: [period] });
        const accQ = accessors.length;
        accessors.push({ bufferView: bvQ, componentType: 5126, count: 5, type: 'VEC4' });

        const samplerIdx = animSamplers.length;
        animSamplers.push({ input: accT, interpolation: 'LINEAR', output: accQ });
        animChannels.push({ sampler: samplerIdx, target: { node: nodeIdx, path: 'rotation' } });
      }
    });

    if (childIndices.length > 0) rootNode.children = childIndices;
    if (animChannels.length > 0) animations.push({ name: 'FSLS_PROP_FAN_SPIN', channels: animChannels, samplers: animSamplers });

    const images = [], textures = [];
    imageSpecs.forEach((img, idx) => {
      const imgBv = bufferViews.length;
      bufferViews.push({ buffer: 0, byteOffset: binOffset, byteLength: img.bytes.byteLength });
      binChunks.push(img.bytes);
      binOffset += img.bytes.byteLength + pad4(img.bytes.byteLength);
      images.push({ bufferView: imgBv, mimeType: img.mime || 'image/png' });
      textures.push({ sampler: 0, source: idx });
    });

    const gltf = {
      asset: { version: '2.0', generator },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes,
      buffers: [{ byteLength: binOffset }],
      bufferViews,
      accessors,
      materials,
      meshes
    };
    if (animations.length > 0) gltf.animations = animations;
    if (images.length > 0) {
      gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: wrapMode, wrapT: wrapMode }];
      gltf.images = images;
      gltf.textures = textures;
    }

    const jsonRaw = new TextEncoder().encode(JSON.stringify(gltf));
    const jsonPad = pad4(jsonRaw.byteLength);
    const jsonLen = jsonRaw.byteLength + jsonPad;
    const total = 12 + 8 + jsonLen + 8 + binOffset;
    const out = new ArrayBuffer(total);
    const dv = new DataView(out);
    const u8 = new Uint8Array(out);

    dv.setUint32(0, 0x46546C67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, total, true);
    dv.setUint32(12, jsonLen, true);
    dv.setUint32(16, 0x4E4F534A, true);
    u8.set(jsonRaw, 20);
    for (let k = 0; k < jsonPad; k++) u8[20 + jsonRaw.byteLength + k] = 0x20;

    const binStart = 20 + jsonLen;
    dv.setUint32(binStart, binOffset, true);
    dv.setUint32(binStart + 4, 0x004E4942, true);
    let writeOff = binStart + 8;
    binChunks.forEach(chunk => {
      u8.set(chunk, writeOff);
      writeOff += chunk.byteLength + pad4(chunk.byteLength);
    });

    const blob = new Blob([out], { type: 'model/gltf-binary' });
    return { blob, url: URL.createObjectURL(blob), parts: rootPrims.length + childIndices.length };
  }

  async function compileLiveryToGlb(item) {
    const cached = compiledGlbUrlCache.get(item.id);
    if (cached) return cached;
    if (inFlightCompiles.has(item.id)) return inFlightCompiles.get(item.id);

    const task = (async () => {
      const baseNoExt = (p) => (p || '').split('/').pop().replace(/\.[^.]+$/, '').toLowerCase();
      let availableTexFiles = [];

      if (item.host === 'github') {
        const texTreeFiles = getRepoFiles(item);
        const rawList = Array.isArray(item.texPaths) && item.texPaths.length > 0 ? item.texPaths : (item.texPath ? [item.texPath] : []);
        availableTexFiles = rawList.map(tp => ({ name: tp.split('/').pop(), path: tp, url: ghRawUrl(item.repo, item.branch, tp) }));
        if (item.texPath && Array.isArray(texTreeFiles)) {
          const dirPrefix = item.texPath.split('/').slice(0, -1).join('/').toLowerCase();
          if (dirPrefix && !/liver(y|ies)[^/]*$/i.test(dirPrefix)) {
            texTreeFiles.forEach(fp => {
              if (fp.toLowerCase().startsWith(dirPrefix + '/') && /\.(png|jpg|jpeg|rgb|dds)$/i.test(fp) && !/lightmap|night|bump|normal/i.test(fp)) {
                if (!availableTexFiles.some(x => x.path === fp)) {
                  availableTexFiles.push({ name: fp.split('/').pop(), path: fp, url: ghRawUrl(item.repo, item.branch, fp) });
                }
              }
            });
          }
        }
      } else if (item.fgTexFilePath) {
        availableTexFiles = [{ name: item.fgTexFilePath.split('/').pop(), path: item.fgTexFilePath, url: fgRawUrl(item.fgTexFilePath) }];
      } else if (item.texDirPath) {
        const dirEntries = await fetchFgTree(item.texDirPath);
        availableTexFiles = dirEntries
          .filter(f => f.type === 'blob' && /\.(png|jpg|jpeg|rgb|dds)$/i.test(f.name) && !/lightmap|night|bump|normal|lit|shadow/i.test(f.name))
          .map(f => ({ name: f.name, path: f.path, url: fgRawUrl(f.path) }));
      }
      if (availableTexFiles.length === 0) throw new Error('No livery texture files');

      let parsed = null, objs = [], primaryAcTexBase = '', matchedTexFile = null, liveryTargetObjects = null;

      if (item.host === 'github') {
        const assembled = await assembleFlightGearGithubModel(item);
        parsed = assembled;
        liveryTargetObjects = assembled.liveryTargetObjects;
        objs = sanitizeAirframeObjects(assembled.objects, assembled.materials, assembled.hiddenSelectObjects);

        const texCounts = new Map();
        objs.forEach(o => {
          if (o.texture) {
            const tb = baseNoExt(o.texture);
            const tag = `${o.fullPath} ${o.name} ${o.texture}`;
            const isXmlLiveryObj = liveryTargetObjects && liveryTargetObjects.get((o.name || '').toLowerCase()) === 'fuselage';
            const weight = isXmlLiveryObj ? 12
              : (/fuse|body|livery|paint|hull|737|738|max|787|777|747|320|321|330|350|380|q400|dh8|e19|crj|a220/i.test(tag) ? 6 : 1);
            texCounts.set(tb, (texCounts.get(tb) || 0) + o.tris.length * weight);
          }
        });
        const sortedAcTex = Array.from(texCounts.entries()).sort((a, b) => b[1] - a[1]);
        primaryAcTexBase = sortedAcTex.length > 0 ? sortedAcTex[0][0] : '';
        const slotFusePath = item.texSlots?.fuselage;
        matchedTexFile = (slotFusePath && availableTexFiles.find(f => f.path === slotFusePath)) || availableTexFiles[0];
      } else {
        const candidateAcPaths = Array.isArray(item.acPaths) && item.acPaths.length > 0 ? item.acPaths.slice() : [item.acPath];
        for (const acPath of candidateAcPaths.slice(0, 3)) {
          const acText = await fetchTextCached(fgRawUrl(acPath));
          const p = parseAc3dText(acText);
          const filteredObjs = sanitizeAirframeObjects(p.objects, p.materials);
          const texCounts = new Map();
          filteredObjs.forEach(o => {
            if (o.texture) {
              const tb = baseNoExt(o.texture);
              const weight = /fuse|body|livery|paint|tail|hull|737|738|787|788|789|777|747|320|321|330|350|380|q400|dh8|e19|crj|a220/i.test(`${o.fullPath} ${o.name} ${o.texture}`) ? 6 : 1;
              texCounts.set(tb, (texCounts.get(tb) || 0) + o.tris.length * weight);
            }
          });
          const sortedAcTex = Array.from(texCounts.entries()).sort((a, b) => b[1] - a[1]);
          const topAcTexBase = sortedAcTex.length > 0 ? sortedAcTex[0][0] : '';
          const exactHit = availableTexFiles.find(tf => topAcTexBase && baseNoExt(tf.name) === topAcTexBase);
          if (exactHit || !parsed) {
            parsed = p; objs = filteredObjs; primaryAcTexBase = topAcTexBase; matchedTexFile = exactHit || null;
          }
          if (exactHit) break;
        }
        if (!matchedTexFile) matchedTexFile = availableTexFiles[0];
      }

      const imageSpecs = [];
      const texIndexByBase = new Map();
      const texIndexByPath = new Map();
      const required = new Set(Object.values(item.texSlots || {}));
      const tryOrder = [matchedTexFile, ...availableTexFiles.filter(f => f !== matchedTexFile)
        .sort((a,b) => Number(required.has(b.path)) - Number(required.has(a.path))).slice(0, Math.max(6,required.size))];
      for (const tf of tryOrder) {
        try {
          const buf = await fetchBinaryCached(tf.url);
          const dec = await decodeTextureBuffer(buf, tf.name);
          if (dec && dec.bytes && dec.bytes.byteLength > 128) {
            const idx = imageSpecs.length;
            imageSpecs.push({ bytes: dec.bytes, mime: dec.mime });
            const bKey = baseNoExt(tf.name);
            if (!texIndexByBase.has(bKey)) texIndexByBase.set(bKey, idx);
            if (tf.path) texIndexByPath.set(tf.path, idx);
          }
        } catch (_) {}
      }
      if (!texIndexByPath.has(matchedTexFile.path)) throw new Error('Missing primary livery texture');
      const primaryTexIdx = 0;

      const slotTexIdx = { fuselage: primaryTexIdx };
      if (item.texSlots) {
        for (const [sKey, sPath] of Object.entries(item.texSlots)) {
          if (texIndexByPath.has(sPath)) slotTexIdx[sKey] = texIndexByPath.get(sPath);
        }
      }
      for (const tf of tryOrder) {
        const idx = texIndexByPath.get(tf.path);
        if (idx === undefined) continue;
        const nm = (tf.name || '').toLowerCase();
        if (slotTexIdx.engine === undefined && /engine|nacelle|cfm|iae|leap|(?:^|[^a-z])(?:pw|ge|rr)(?![a-z])/.test(nm)) slotTexIdx.engine = idx;
        if (slotTexIdx.wing === undefined && /wing|sharklet|winglet/.test(nm)) slotTexIdx.wing = idx;
        if (slotTexIdx.tail === undefined && /tail|fin|vstab/.test(nm)) slotTexIdx.tail = idx;
      }

      const baseTreeFiles = item.host === 'github'
        ? (repoFileStore[item.baseRepoKey] || repoFileStore[`${item.baseRepo || item.repo}@${item.baseBranch || item.branch}`] || getRepoFiles(item))
        : null;
      const baseModelRepo = item.baseRepo || item.repo;
      const baseModelBranch = item.baseBranch || item.branch;

      const liveryProtectedBases = new Set([primaryAcTexBase]);
      objs.forEach(o => {
        const nLow = (o.name || '').toLowerCase();
        if (o.texture && liveryTargetObjects && liveryTargetObjects.has(nLow)) {
          liveryProtectedBases.add(baseNoExt(o.texture));
        }
      });

      if (item.host === 'github' && Array.isArray(baseTreeFiles)) {
        const referencedBases = new Set();
        objs.forEach(o => { if (o.texture) referencedBases.add(baseNoExt(o.texture)); });
        for (const rb of referencedBases) {
          if (!rb || liveryProtectedBases.has(rb) || texIndexByBase.has(rb) || imageSpecs.length >= 14) continue;
          if (/^(fuselage|livery|default|paint|tail|body)$/i.test(rb)) continue;
          const repoTex = baseTreeFiles.find(fp =>
            baseNoExt(fp) === rb &&
            /\.(png|jpg|jpeg|rgb|dds)$/i.test(fp) &&
            !/liver(y|ies)[^/]*\//i.test(fp) &&
            !/lightmap|night|bump|normal/i.test(fp)
          );
          if (repoTex) {
            try {
              const buf = await fetchBinaryCached(ghRawUrl(baseModelRepo, baseModelBranch, repoTex));
              const dec = await decodeTextureBuffer(buf, repoTex.split('/').pop());
              if (dec && dec.bytes && dec.bytes.byteLength > 128) {
                texIndexByBase.set(rb, imageSpecs.length);
                imageSpecs.push({ bytes: dec.bytes, mime: dec.mime });
              }
            } catch (_) {}
          }
        }
      }

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      let totalTris = 0;
      const smoothNormMap = new Map();
      const vKey = (p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)}`;

      objs.forEach(o => {
        o.tris.forEach(({ a, b, c }) => {
          const va = o.verts[a.vi], vb = o.verts[b.vi], vc = o.verts[c.vi];
          if (!va || !vb || !vc) return;
          totalTris++;
          [va, vb, vc].forEach(p => {
            if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
            if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
            if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
          });
          const ux = vb[0]-va[0], uy = vb[1]-va[1], uz = vb[2]-va[2];
          const vx = vc[0]-va[0], vy = vc[1]-va[1], vz = vc[2]-va[2];
          const nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
          [va, vb, vc].forEach(p => {
            const k = vKey(p);
            const acc = smoothNormMap.get(k);
            if (acc) { acc[0]+=nx; acc[1]+=ny; acc[2]+=nz; }
            else smoothNormMap.set(k, [nx, ny, nz]);
          });
        });
      });
      if (totalTris < 24) throw new Error('Empty mesh');

      const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
      const sizeX = maxX - minX, sizeZ = maxZ - minZ;

      const yThresh = (maxY - cy) * 0.62;
      let tailCount = 0, sumTX = 0, sumTZ = 0;
      objs.forEach(o => o.verts.forEach(p => {
        if ((p[1] - cy) > yThresh) { tailCount++; sumTX += (p[0] - cx); sumTZ += (p[2] - cz); }
      }));
      let longIsX = sizeX >= sizeZ;
      if (tailCount > 4) {
        const avgX = Math.abs(sumTX / tailCount), avgZ = Math.abs(sumTZ / tailCount);
        if (avgX > avgZ * 1.35) longIsX = true;
        else if (avgZ > avgX * 1.35) longIsX = false;
      }
      const tailSign = tailCount > 0 ? ((longIsX ? (sumTX / tailCount) : (sumTZ / tailCount)) >= 0 ? 1 : -1) : 1;
      const lenM = longIsX ? sizeX : sizeZ;
      const spanM = longIsX ? sizeZ : sizeX;
      const aspect = spanM / Math.max(1, lenM);
      if (lenM < 6 || spanM < 6 || aspect < 0.30 || aspect > 2.2) {
        throw new Error(`Incomplete airframe (${Math.round(lenM)}m x ${Math.round(spanM)}m)`);
      }

      const toCanonicalPos = (p) => {
        const dx = p[0] - cx, dy = p[1] - cy, dz = p[2] - cz;
        return [longIsX ? (dz * tailSign) : (-dx * tailSign), dy, -(longIsX ? dx : dz) * tailSign];
      };
      const toCanonicalVec = (v) => [
        longIsX ? (v[2] * tailSign) : (-v[0] * tailSign),
        v[1],
        -(longIsX ? v[0] : v[2]) * tailSign
      ];

      const texBuckets = new Map(), colorBuckets = new Map(), gearBuckets = new Map(), propObjects = [];
      const anyHasTex = objs.some(o => !!o.texture);
      const getOrCreateBucket = (map, key, matDef) => {
        if (!map.has(key)) map.set(key, { pos: [], norm: [], uv: [], material: matDef });
        return map.get(key);
      };

      objs.forEach(o => {
        const objTag = `${o.fullPath} ${o.name} ${o.texture}`;
        const nLow = (o.name || '').toLowerCase();
        const isGear = /gear|wheel|tire|tyre|strut|bogie|undercarriage|retract|oleo|axle|brake|nosegear|maingear|mlg|nlg/i.test(objTag);
        const isProp = !isGear && /prop|propeller|rotor|spinner|blade|fan|impeller/i.test(`${o.fullPath} ${o.name}`);
        const isGlass = /glass|windshield|window|canopy/i.test(objTag);

        const xmlSlot = liveryTargetObjects ? liveryTargetObjects.get(nLow) : null;
        const isMainBody = !!xmlSlot || /fuse|body|tail|vstab|wing|livery|paint|hull|fin|sharklet|winglet/i.test(objTag);
        const isAuxPart = !isMainBody && (isGlass || /chrome|tire|wheel/i.test(objTag));
        const tb = o.texture ? baseNoExt(o.texture) : '';

        let mappedTexIdx = null;
        if (xmlSlot) mappedTexIdx = slotTexIdx[xmlSlot] ?? primaryTexIdx;
        else if (slotTexIdx.engine !== undefined && /engine|nacelle|cowling|pylon/i.test(objTag)) mappedTexIdx = slotTexIdx.engine;
        else if (slotTexIdx.tail !== undefined && /tail|vstab|fin/i.test(objTag)) mappedTexIdx = slotTexIdx.tail;
        else if (slotTexIdx.wing !== undefined && /wing|sharklet|winglet/i.test(objTag)) mappedTexIdx = slotTexIdx.wing;
        else if (tb && liveryProtectedBases.has(tb)) mappedTexIdx = primaryTexIdx;
        else if (tb && texIndexByBase.has(tb)) mappedTexIdx = texIndexByBase.get(tb);
        else if (!primaryAcTexBase || !tb || tb === primaryAcTexBase || /^(fuselage|livery|default|paint|body)$/i.test(tb)) mappedTexIdx = primaryTexIdx;

        const useLiveryTex = imageSpecs.length > 0 && !isAuxPart && (anyHasTex ? ((!!o.texture || !!xmlSlot) && mappedTexIdx !== null) : true);

        if (isProp && o.verts.length >= 3) {
          let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
          o.verts.forEach(vp => {
            const cp = toCanonicalPos(vp);
            if (cp[0] < pMinX) pMinX = cp[0]; if (cp[0] > pMaxX) pMaxX = cp[0];
            if (cp[1] < pMinY) pMinY = cp[1]; if (cp[1] > pMaxY) pMaxY = cp[1];
            if (cp[2] < pMinZ) pMinZ = cp[2]; if (cp[2] > pMaxZ) pMaxZ = cp[2];
          });
          const rad = Math.max(pMaxX - pMinX, pMaxY - pMinY) * 0.5;
          if (rad > 0.25 && rad < 4.5) {
            propObjects.push({ obj: o, center: [(pMinX + pMaxX) * 0.5, (pMinY + pMaxY) * 0.5, (pMinZ + pMaxZ) * 0.5] });
            return;
          }
        }

        o.tris.forEach(({ a, b, c, mat }) => {
          const va = o.verts[a.vi], vb = o.verts[b.vi], vc = o.verts[c.vi];
          if (!va || !vb || !vc) return;
          const ux = vb[0]-va[0], uy = vb[1]-va[1], uz = vb[2]-va[2];
          const vx = vc[0]-va[0], vy = vc[1]-va[1], vz = vc[2]-va[2];
          let fnx = uy*vz - uz*vy, fny = uz*vx - ux*vz, fnz = ux*vy - uy*vx;
          const fnl = Math.hypot(fnx, fny, fnz) || 1;
          fnx /= fnl; fny /= fnl; fnz /= fnl;
          const cFn = toCanonicalVec([fnx, fny, fnz]);

          let dst = null;
          if (isGear) {
            const mDef = parsed.materials[mat] || { rgba: [0.22, 0.24, 0.28, 1.0] };
            dst = getOrCreateBucket(gearBuckets, `gear_${mat}`, {
              doubleSided: true,
              pbrMetallicRoughness: { baseColorFactor: mDef.rgba, metallicFactor: 0.25, roughnessFactor: 0.55 }
            });
          } else if (useLiveryTex) {
            const tIdx = mappedTexIdx ?? primaryTexIdx;
            dst = getOrCreateBucket(texBuckets, `tex_${tIdx}`, {
              doubleSided: true,
              pbrMetallicRoughness: { baseColorTexture: { index: tIdx }, metallicFactor: 0.04, roughnessFactor: 0.48 }
            });
          } else if (isGlass) {
            dst = getOrCreateBucket(colorBuckets, 'glass_tinted', {
              doubleSided: true,
              alphaMode: 'BLEND',
              pbrMetallicRoughness: { baseColorFactor: [0.12, 0.20, 0.28, 0.42], metallicFactor: 0.15, roughnessFactor: 0.12 }
            });
          } else {
            const mDef = parsed.materials[mat] || { rgba: [0.85, 0.87, 0.90, 1.0] };
            const matObj = {
              doubleSided: true,
              pbrMetallicRoughness: { baseColorFactor: mDef.rgba, metallicFactor: 0.08, roughnessFactor: 0.46 }
            };
            if (mDef.rgba[3] < 0.95) matObj.alphaMode = 'BLEND';
            dst = getOrCreateBucket(colorBuckets, `col_${mat}`, matObj);
          }

          [a, b, c].forEach((ref, idx) => {
            const p = idx === 0 ? va : idx === 1 ? vb : vc;
            const cp = toCanonicalPos(p);
            dst.pos.push(cp[0], cp[1], cp[2]);
            const sn = smoothNormMap.get(vKey(p));
            if (sn) {
              const sl = Math.hypot(sn[0], sn[1], sn[2]) || 1;
              if ((sn[0]/sl)*fnx + (sn[1]/sl)*fny + (sn[2]/sl)*fnz > 0.66) {
                const cSn = toCanonicalVec([sn[0]/sl, sn[1]/sl, sn[2]/sl]);
                dst.norm.push(cSn[0], cSn[1], cSn[2]);
              } else dst.norm.push(cFn[0], cFn[1], cFn[2]);
            } else dst.norm.push(cFn[0], cFn[1], cFn[2]);
            dst.uv.push(ref.u, ref.v);
          });
        });
      });

      const specs = [...Array.from(texBuckets.values()), ...Array.from(colorBuckets.values())];
      if (specs.length === 0) throw new Error('No renderable geometry');

      const childNodes = [];
      const hasGear = gearBuckets.size > 0;
      if (hasGear) childNodes.push({ name: 'FSLS_GEAR', specs: Array.from(gearBuckets.values()) });

      const propClusters = [];
      propObjects.forEach(po => {
        const hit = propClusters.find(cl => Math.hypot(cl.center[0] - po.center[0], cl.center[1] - po.center[1]) < 1.8);
        if (hit) hit.items.push(po);
        else propClusters.push({ center: po.center.slice(), items: [po] });
      });

      propClusters.forEach((cl, idx) => {
        const pBuckets = new Map();
        const [cx0, cy0, cz0] = cl.center;
        cl.items.forEach(po => {
          po.obj.tris.forEach(({ a, b, c, mat }) => {
            const va = po.obj.verts[a.vi], vb = po.obj.verts[b.vi], vc = po.obj.verts[c.vi];
            if (!va || !vb || !vc) return;
            const ux = vb[0]-va[0], uy = vb[1]-va[1], uz = vb[2]-va[2];
            const vx = vc[0]-va[0], vy = vc[1]-va[1], vz = vc[2]-va[2];
            let fnx = uy*vz - uz*vy, fny = uz*vx - ux*vz, fnz = ux*vy - uy*vx;
            const fnl = Math.hypot(fnx, fny, fnz) || 1;
            const cFn = toCanonicalVec([fnx/fnl, fny/fnl, fnz/fnl]);
            const mDef = parsed.materials[mat] || { rgba: [0.25, 0.27, 0.30, 1.0] };
            const dst = getOrCreateBucket(pBuckets, `prop_${mat}`, {
              doubleSided: true,
              pbrMetallicRoughness: { baseColorFactor: mDef.rgba, metallicFactor: 0.30, roughnessFactor: 0.42 }
            });
            [a, b, c].forEach((ref, vi) => {
              const p = vi === 0 ? va : vi === 1 ? vb : vc;
              const cp = toCanonicalPos(p);
              dst.pos.push(cp[0] - cx0, cp[1] - cy0, cp[2] - cz0);
              dst.norm.push(cFn[0], cFn[1], cFn[2]);
              dst.uv.push(ref.u, ref.v);
            });
          });
        });
        if (pBuckets.size > 0) {
          childNodes.push({
            name: `FSLS_PROP_${idx}`,
            translation: [cx0, cy0, cz0],
            animType: 'spinZ',
            periodSec: 0.42,
            direction: idx % 2 === 0 ? 1 : -1,
            specs: Array.from(pBuckets.values())
          });
        }
      });

      const packed = packBucketsToGlb(specs, imageSpecs, 'FSLS Studio LDB AC3D->GLB', childNodes);
      const result = {
        blob: packed.blob,
        url: packed.url,
        fam: item.fam,
        variantKey: item.variantKey || null,
        label: item.label,
        source: item.source,
        airlineIcao: item.airlineIcao || null,
        airlineIata: item.airlineIata || null,
        headingOffsetDeg: 0,
        lightAnchors: computeCanonicalLightAnchors(lenM, spanM, minY - cy, maxY - cy),
        animStats: { spinNodes: propClusters.length, hasGear },
        meshStats: { parts: packed.parts, lenM: Math.round(lenM), spanM: Math.round(spanM) }
      };
      setCompiledGlbCache(item.id, result);
      return result;
    })();

    inFlightCompiles.set(item.id, task);
    try { return await task; } finally { inFlightCompiles.delete(item.id); }
  }

  // Branded Top-Tier Livery Texture Generator (for Porter, newest 2017+ ACA, 2018+ WJA, or unmatched carriers)
  async function createBrandedLiveryPng(airline) {
    const w = 2048, h = 1024;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    const bellyGrad = ctx.createLinearGradient(0, h * 0.72, 0, h);
    bellyGrad.addColorStop(0, '#eef2f6');
    bellyGrad.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = bellyGrad;
    ctx.fillRect(0, h * 0.76, w, h * 0.24);

    const isPorter = airline.icao === 'POE';
    const isAirCanada = airline.icao === 'ACA';
    const isWestJet = airline.icao === 'WJA' || airline.icao === 'WEN';
    const isSpirit = airline.icao === 'NKS';
    const isFrontier = airline.icao === 'FFT';

    const drawMapleLeaf = (cx, cy, r, fill) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(r / 100, r / 100);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(0, -92);
      ctx.lineTo(18, -46); ctx.lineTo(44, -56); ctx.lineTo(34, -18);
      ctx.lineTo(78, -32); ctx.lineTo(66, -4);  ctx.lineTo(90, 10);
      ctx.lineTo(42, 34);  ctx.lineTo(50, 56);  ctx.lineTo(10, 44);
      ctx.lineTo(8, 92);   ctx.lineTo(-8, 92);  ctx.lineTo(-10, 44);
      ctx.lineTo(-50, 56); ctx.lineTo(-42, 34); ctx.lineTo(-90, 10);
      ctx.lineTo(-66, -4); ctx.lineTo(-78, -32);ctx.lineTo(-34, -18);
      ctx.lineTo(-44, -56);ctx.lineTo(-18, -46);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    if (isSpirit) {
      ctx.fillStyle = '#FFE600';
      ctx.fillRect(0, 0, w, h);
    } else if (isAirCanada) {
      ctx.fillStyle = '#0b0f17';
      ctx.fillRect(0, h * 0.73, w, h * 0.27);
      ctx.beginPath();
      ctx.moveTo(w * 0.73, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h * 0.76); ctx.lineTo(w * 0.67, h * 0.76);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.roundRect(w * 0.04, h * 0.49, w * 0.09, h * 0.085, 22);
      ctx.fill();
      ctx.strokeStyle = '#D81E05'; ctx.lineWidth = 14;
      ctx.beginPath(); ctx.arc(w * 0.87, h * 0.28, 122, 0, Math.PI * 2); ctx.stroke();
      drawMapleLeaf(w * 0.87, h * 0.28, 92, '#D81E05');
    } else if (isWestJet) {
      const tailGrad = ctx.createLinearGradient(w * 0.70, h * 0.78, w, 0);
      tailGrad.addColorStop(0, '#002647');
      tailGrad.addColorStop(0.55, '#004E7C');
      tailGrad.addColorStop(1, '#00A19C');
      ctx.fillStyle = tailGrad;
      ctx.beginPath();
      ctx.moveTo(w * 0.73, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h * 0.78); ctx.lineTo(w * 0.67, h * 0.78);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#00A19C';
      ctx.beginPath();
      ctx.moveTo(w * 0.69, h * 0.78);
      ctx.quadraticCurveTo(w * 0.82, h * 0.56, w, h * 0.42);
      ctx.lineTo(w, h * 0.78); ctx.closePath(); ctx.fill();
      drawMapleLeaf(w * 0.87, h * 0.28, 96, '#ffffff');
      drawMapleLeaf(w * 0.87, h * 0.28, 62, '#00A19C');
      drawMapleLeaf(w * 0.87, h * 0.28, 44, '#ffffff');
    } else if (isPorter) {
      ctx.fillStyle = '#0C1D36';
      ctx.beginPath();
      ctx.moveTo(w * 0.74, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h * 0.78); ctx.lineTo(w * 0.68, h * 0.78);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1E3A5F'; ctx.fillRect(0, h * 0.64, w * 0.76, h * 0.045);
      ctx.fillStyle = '#64748B'; ctx.fillRect(0, h * 0.685, w * 0.76, h * 0.016);
    } else {
      ctx.fillStyle = airline.primary || '#0284c7';
      ctx.beginPath();
      ctx.moveTo(w * 0.75, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h * 0.78); ctx.lineTo(w * 0.70, h * 0.78);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = airline.secondary || '#0f172a'; ctx.fillRect(0, h * 0.66, w * 0.75, h * 0.032);
      ctx.fillStyle = airline.accent || '#38bdf8'; ctx.fillRect(0, h * 0.692, w * 0.75, h * 0.014);
    }

    ctx.fillStyle = '#1e293b';
    for (let wx = Math.round(w * 0.14); wx < Math.round(w * 0.70); wx += 26) {
      ctx.beginPath();
      ctx.roundRect(wx, Math.round(h * 0.56), 13, 20, 5);
      ctx.fill();
    }

    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (isAirCanada) {
      ctx.strokeStyle = '#D81E05'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(w * 0.19, h * 0.47, 34, 0, Math.PI * 2); ctx.stroke();
      drawMapleLeaf(w * 0.19, h * 0.47, 25, '#D81E05');
      ctx.fillStyle = '#0b0f17'; ctx.font = '800 80px Inter, -apple-system, sans-serif';
      ctx.fillText('AIR CANADA', w * 0.225, h * 0.475);
    } else if (isWestJet) {
      drawMapleLeaf(w * 0.185, h * 0.47, 32, '#00A19C');
      ctx.fillStyle = '#003057'; ctx.font = '800 84px Inter, -apple-system, sans-serif';
      ctx.fillText('WESTJET', w * 0.22, h * 0.475);
    } else if (isPorter) {
      ctx.fillStyle = '#0C1D36'; ctx.font = '800 92px Inter, -apple-system, sans-serif';
      ctx.fillText('porter', w * 0.16, h * 0.48);
      ctx.fillStyle = '#ffffff'; ctx.font = '800 78px Inter, -apple-system, sans-serif';
      ctx.textAlign = 'center'; ctx.fillText('porter', w * 0.86, h * 0.28);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(w * 0.86, h * 0.28, 128, 0, Math.PI * 2); ctx.stroke();
    } else if (isSpirit) {
      ctx.fillStyle = '#111827'; ctx.font = '900 108px Inter, -apple-system, sans-serif';
      ctx.fillText('spirit', w * 0.18, h * 0.48);
    } else {
      ctx.fillStyle = isFrontier ? '#006847' : (airline.primary || '#0f172a');
      ctx.font = '800 84px Inter, -apple-system, sans-serif';
      ctx.fillText((airline.name || airline.icao || 'AIRLINE').toUpperCase(), w * 0.16, h * 0.48);
      ctx.fillStyle = '#ffffff'; ctx.font = '800 68px Inter, -apple-system, sans-serif';
      ctx.textAlign = 'center'; ctx.fillText(airline.iata || airline.icao || '', w * 0.86, h * 0.28);
    }
    ctx.restore();

    ctx.fillStyle = (isPorter || isAirCanada || isWestJet) ? '#e2e8f0' : '#334155';
    ctx.font = '700 28px Inter, monospace';
    ctx.fillText(airline.reg || airline.icao || '', w * 0.69, h * 0.62);

    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function compileBrandedAirframeToGlb(airline, preferredFam = null, variant = null) {
    const fam = preferredFam || airline.defaultFam || 'A320';
    const cacheKey = `branded:${airline.icao}:${fam}:${variant || ""}`;
    const cached = compiledGlbUrlCache.get(cacheKey);
    if (cached) return cached;

    const allBases = Object.values(baseAircraftCatalog);
    const bases = allBases.filter(b => b.fam === fam);
    const famBase = bases.find(b => variant && [...(b.modelXmlCandidates || []),...(b.acPaths || [])]
      .some(path => extractVariantKey(path.split('/').pop()) === variant)) || bases[0];
    if (!famBase) throw new Error(`No base airframe indexed for ${fam}`);

    const picked = matchVariantModel(variant, famBase.modelXmlCandidates, famBase.acPaths);
    const assembled = await assembleFlightGearGithubModel({...famBase, acPath:picked.primary, modelXmlPath:picked.modelXmlPath});
    const objs = sanitizeAirframeObjects(assembled.objects, assembled.materials, assembled.hiddenSelectObjects);

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    objs.forEach(o => o.verts.forEach(p => {
      if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
      if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
    }));
    const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
    const sizeX = maxX - minX, sizeZ = maxZ - minZ;

    const yThresh = (maxY - cy) * 0.62;
    let tailCount = 0, sumTX = 0, sumTZ = 0;
    objs.forEach(o => o.verts.forEach(p => {
      if ((p[1] - cy) > yThresh) { tailCount++; sumTX += (p[0] - cx); sumTZ += (p[2] - cz); }
    }));
    let longIsX = sizeX >= sizeZ;
    if (tailCount > 4) {
      const avgX = Math.abs(sumTX / tailCount), avgZ = Math.abs(sumTZ / tailCount);
      if (avgX > avgZ * 1.35) longIsX = true;
      else if (avgZ > avgX * 1.35) longIsX = false;
    }
    const tailSign = tailCount > 0 ? ((longIsX ? (sumTX / tailCount) : (sumTZ / tailCount)) >= 0 ? 1 : -1) : 1;
    const lenM = longIsX ? sizeX : sizeZ;
    const spanM = longIsX ? sizeZ : sizeX;
    const heightM = Math.max(2, maxY - minY);

    const toCanonicalPos = (p) => {
      const dx = p[0] - cx, dy = p[1] - cy, dz = p[2] - cz;
      return [longIsX ? (dz * tailSign) : (-dx * tailSign), dy, -(longIsX ? dx : dz) * tailSign];
    };
    const toCanonicalVec = (v) => [
      longIsX ? (v[2] * tailSign) : (-v[0] * tailSign),
      v[1],
      -(longIsX ? v[0] : v[2]) * tailSign
    ];

    const pngBytes = await createBrandedLiveryPng(airline);
    const engineColor = airline.icao === 'ACA' ? [0.06, 0.08, 0.11, 1.0]
      : ((airline.icao === 'WJA' || airline.icao === 'WEN') ? hexToRgb01('#003057') : hexToRgb01(airline.primary));
    const bodyBucket = { pos: [], norm: [], uv: [], material: { doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0.05, roughnessFactor: 0.44 } } };
    const wingBucket = { pos: [], norm: [], uv: [], material: { doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.84, 0.87, 0.91, 1.0], metallicFactor: 0.14, roughnessFactor: 0.42 } } };
    const accentBucket = { pos: [], norm: [], uv: [], material: { doubleSided: true, pbrMetallicRoughness: { baseColorFactor: engineColor, metallicFactor: 0.12, roughnessFactor: 0.40 } } };
    const gearBucket = { pos: [], norm: [], uv: [], material: { doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.22, 0.24, 0.28, 1.0], metallicFactor: 0.25, roughnessFactor: 0.55 } } };

    const halfL = Math.max(1, lenM * 0.5);
    objs.forEach(o => {
      const tag = `${o.fullPath} ${o.name} ${o.texture}`;
      const isGear = /gear|wheel|tire|tyre|strut|bogie|undercarriage|oleo|axle|brake|nosegear|maingear|mlg|nlg/i.test(tag);
      const isWing = !isGear && /wing|flap|aileron|slat|spoiler/i.test(tag);
      const isEngine = !isGear && /engine|nacelle|cowling|pylon|prop|spinner|blade/i.test(tag);
      const dst = isGear ? gearBucket : (isWing ? wingBucket : (isEngine ? accentBucket : bodyBucket));

      o.tris.forEach(({ a, b, c }) => {
        const va = o.verts[a.vi], vb = o.verts[b.vi], vc = o.verts[c.vi];
        if (!va || !vb || !vc) return;
        const ux = vb[0]-va[0], uy = vb[1]-va[1], uz = vb[2]-va[2];
        const vx = vc[0]-va[0], vy = vc[1]-va[1], vz = vc[2]-va[2];
        let fnx = uy*vz - uz*vy, fny = uz*vx - ux*vz, fnz = ux*vy - uy*vx;
        const fnl = Math.hypot(fnx, fny, fnz) || 1;
        const cFn = toCanonicalVec([fnx/fnl, fny/fnl, fnz/fnl]);
        [va, vb, vc].forEach(p => {
          const cp = toCanonicalPos(p);
          dst.pos.push(cp[0], cp[1], cp[2]);
          dst.norm.push(cFn[0], cFn[1], cFn[2]);
          dst.uv.push(
            Math.max(0, Math.min(1, (halfL - cp[2]) / (2 * halfL))),
            Math.max(0, Math.min(1, ((maxY - cy) - cp[1]) / heightM))
          );
        });
      });
    });

    const specs = [bodyBucket, wingBucket, accentBucket].filter(b => b.pos.length >= 9);
    const childNodes = gearBucket.pos.length >= 9 ? [{ name: 'FSLS_GEAR', specs: [gearBucket] }] : [];
    const packed = packBucketsToGlb(specs, [{ bytes: pngBytes, mime: 'image/png' }], 'FSLS Studio LDB Airframe', childNodes, 33071);

    const result = {
      blob: packed.blob,
      url: packed.url,
      fam: famBase.fam,
      variantKey: null,
      airlineIcao: airline.icao,
      airlineIata: airline.iata,
      headingOffsetDeg: 0,
      lightAnchors: computeCanonicalLightAnchors(lenM, spanM, minY - cy, maxY - cy),
      animStats: { spinNodes: 0, hasGear: childNodes.length > 0 },
      meshStats: { parts: packed.parts, lenM: Math.round(lenM), spanM: Math.round(spanM) },
      label: `${famBase.folder} — ${airline.name}`,
      source: 'FSLS Studio LDB'
    };
    setCompiledGlbCache(cacheKey, result);
    return result;
  }

  // =========================================================================
  // 11. PUBLIC DROP-IN API (`window.FslsStudioLdb`)
  // =========================================================================
  // A generic palette study. Never substitute this mesh for a catalog hit.
  function conceptJet(code) {
    const airline = resolveAirline(code);
    if (!airline) throw Error('Unknown airline');
    const specs = ['#f7fafc', airline.primary, airline.secondary, '#172539', '#bccad9', airline.accent].map(hex => ({
      pos: [], norm: [], uv: [], material: {doubleSided:true, pbrMetallicRoughness:{
        baseColorFactor:hexToRgb01(hex).map(x=>x ** 2.2), metallicFactor:0.08, roughnessFactor:0.48
      }}
    }));
    function tri(i,a,b,c) {
      const [x,y,z]=b.map((v,k)=>v-a[k]), [u,v,w]=c.map((n,k)=>n-a[k]);
      const n=[y*w-z*v,z*u-x*w,x*v-y*u], length=Math.hypot(...n);
      if (!length) return;
      for(const p of [a,b,c]){
        specs[i].pos.push(...p);
        specs[i].norm.push(...n.map(d=>d/length));
        specs[i].uv.push(0,0);
      }
    }
    function quad(i,a,b,c,d){tri(i,a,b,c);tri(i,a,c,d)}
    function tube(x,y,profile,color){
      const point=([z,r,h=0],a)=>[x+r*Math.cos(a),y+h+r*Math.sin(a),z];
      profile.slice(1).forEach((p,k)=>{
        for(let j=0;j<32;j++){
          const a=j*Math.PI/16,b=(j+1)*Math.PI/16;
          quad(color(k,Math.sin((a+b)/2)),point(profile[k],a),point(profile[k],b),point(p,b),point(p,a));
        }
      });
    }
    tube(0,0,[[-19,0,-.6],[-18,1,-.4],[-16,1.7,-.12],[-14,2],[10,2],[14,1.55,.4],[18,.55,1],[19,0,1]],
      (k,h)=>k===2 && h>.25 && h<.8?3:k>4?1:h<-.5?2:h<-.3?1:0);
    for(const s of [-1,1]){
      quad(4,[s,-.6,-4],[s,-.6,5],[s*17,.6,10],[s*17,.6,8.6]);
      quad(1,[s*17,.6,8.6],[s*17,.6,10],[s*17.5,2.6,10.7],[s*17.5,2.6,10]);
      quad(2,[s,1,13],[s,1,17],[s*7,1.6,19],[s*7,1.6,17.5]);
      tube(s*6,-1.7,[[-4,0],[-4,1.12],[-3.8,1.25],[-1,1.2],[.5,.85],[.5,0]],k=>[3,4,1,2,3][k]);
      for(let j=0;j<34;j++){
        const z=-13+j*.68;
        quad(3,[s*2,.22,z],[s*2,.22,z+.29],[s*1.95,.54,z+.29],[s*1.95,.54,z]);
      }
    }
    quad(1,[0,1,10],[0,1,18],[0,8,18],[0,8,16]);
    quad(5,[0,3,12],[0,3,18],[0,5,18],[0,4,13]);
    const packed=packBucketsToGlb(specs,[],'FSLS LDB palette study');
    URL.revokeObjectURL(packed.url);
    return {blob:packed.blob,label:airline.name+' concept jet',fam:'generic',source:'Generated color study · not a catalog aircraft'};
  }

  const FslsStudioLdb = {
    conceptJet,
    version: '4.0.0-LDB-TRACK',

    /**
     * Initialize the FSLS Studio LDB catalog (resolves fast once Phase 1A or IndexedDB cache is ready).
     * @param {Object} [options] - { ldbUrl, forceRefresh, waitForFullIndex, onProgress }
     */
    async init(options = {}) {
      if (options.ldbUrl) ldbUrl = options.ldbUrl;
      const fullTask = indexAllRepositories(!!options.forceRefresh, options.onProgress || null);
      await Promise.all([
        fetchFslsLdbCatalog(),
        options.waitForFullIndex ? fullTask : (fastReadyPromise || fullTask)
      ]);
      return {
        ready: indexReady,
        complete: indexComplete,
        airlinesCount: AIRLINES.length,
        modelsCount: liveriesList.length
      };
    },

    /** Resolve ICAO ('WJA'), IATA ('WS'), callsign ('WJA142'/'WS142'), or name ('WestJet'). */
    resolveAirline,

    /** Resolve ICAO aircraft typecode ('B38M', 'DH8D', 'B789', 'A20N') -> { fam, variantKey }. */
    resolveTypecode,

    /** Search & score matching liveries by { airline, callsign, typecode, fam, variantKey, strictModern }. */
    findLiveries,

    /** Return all indexed liveries belonging to a given airline (accepts 'WS', 'WJA', 'WestJet', etc.). */
    listModelsByAirline(codeOrCallsign, typecodeOrFam = null) {
      return findLiveries({ airline: codeOrCallsign, typecode: typecodeOrFam, strictModern: false });
    },

    /** Compile a specific catalog livery object (from `getCatalog()` or `findLiveries()`) to a .GLB Blob URL. */
    compileLivery: compileLiveryToGlb,

    /**
     * ONE-CALL FLIGHT RESOLVER FOR FSLS TRACK:
     * Accepts `{ callsign, airline, icao, iata, typecode, fam, variantKey }`
     * and returns a compiled `.glb` Blob URL + metadata ready for CesiumJS / Three.js.
     */
    async getModelGlb(query = {}) {
      if (!indexReady) await this.init();
      const airline = resolveAirline(query.airline || query.callsign || query.icao || query.iata) || {
        icao: (query.airline || query.icao || 'GEN').toString().toUpperCase().slice(0, 3),
        iata: (query.iata || '').toString().toUpperCase().slice(0, 2),
        name: query.airline || query.callsign || 'Aircraft',
        defaultFam: 'A320',
        operatedFams: ['A320', 'B737'],
        primary: '#0284c7',
        secondary: '#0f172a',
        accent: '#38bdf8',
        reg: query.reg || '',
        tokens: []
      };

      const tc = resolveTypecode(query.typecode || query.fam);
      const fam = query.fam || tc.fam || null;
      const variantKey = query.variantKey || tc.variantKey || null;

      // Tier 1: Check FSLS LDB Firebase Realtime Database
      const ldbHit = findLdbEntry(airline, fam);
      if (!query.skipCloud && ldbHit && (!ldbHit.fam || ldbHit.fam === (fam || airline.defaultFam)) && (!variantKey || !ldbHit.variantKey || variantKey === ldbHit.variantKey) && /^https:\/\//i.test(ldbHit.glbUrl)) {
        return {
          url: ldbHit.glbUrl,
          blob: null,
          airline,
          fam: ldbHit.fam || fam || airline.defaultFam,
          variantKey: ldbHit.variantKey || null,
          label: `${airline.name} (${ldbHit.fam || airline.defaultFam})`,
          source: 'FSLS Studio LDB Cloud',
          headingOffsetDeg: ldbHit.headingOffsetDeg || 0,
          lightAnchors: ldbHit.lightAnchors || null,
          animStats: ldbHit.animStats || { spinNodes: 0, hasGear: false },
          meshStats: ldbHit.meshStats || { parts: 12, lenM: 45, spanM: 42 }
        };
      }

      // Tier 2: Compile top-tier matched livery & 3D airframe
      const attempted = new Set();
      const tryCandidates = async (strictModernFlag) => {
        const candidates = findLiveries({ airline, fam, variantKey, strictModern: strictModernFlag });
        for (const item of candidates.filter(i => !attempted.has(i.id) && (!variantKey || !i.variantKey || i.variantKey === variantKey)).slice(0, 6)) {
          try {
            attempted.add(item.id);
            const compiled = await compileLiveryToGlb(item);
            return { ...compiled, airline };
          } catch (_) {}
        }
        return null;
      };

      let res = await tryCandidates(true);
      if (!res && !indexComplete) {
        await indexAllRepositories(false);
        res = await tryCandidates(true);
      }

      if (!res) res = await tryCandidates(false);

      // Tier 3: Branded authentic livery onto real 3D airframe (newest ACA/WJA/Porter or fallback)
      if (!res) {
        try {
          const branded = await compileBrandedAirframeToGlb(airline, fam || airline.defaultFam, variantKey);
          return { ...branded, airline, source: 'Branded airframe (fallback)' };
        } catch (_) {}
      }


      if (!res) throw new Error(`No 3D aircraft model available for ${airline.icao} (${fam || 'any'})`);
      return res;
    },

    /**
     * CESIUMJS DROP-IN HELPER:
     * Loads and places a tracked flight's 3D aircraft model directly into a CesiumJS Viewer.
     * @param {Cesium.Viewer} viewer
     * @param {Object} opts - { callsign, airline, typecode, fam, lat, lon, altM, headingDeg, pitchDeg, rollDeg, scale, gearDown, animate }
     */
    async createCesiumModel(viewer, opts = {}) {
      if (typeof Cesium === 'undefined' || !viewer) {
        throw new Error('CesiumJS viewer is required for createCesiumModel()');
      }
      const resolved = await this.getModelGlb(opts);
      const pos = Cesium.Cartesian3.fromDegrees(opts.lon || 0, opts.lat || 0, opts.altM || 0);
      const hpr = new Cesium.HeadingPitchRoll(
        Cesium.Math.toRadians((opts.headingDeg || 0) + (resolved.headingOffsetDeg || 0)),
        Cesium.Math.toRadians(opts.pitchDeg || 0),
        Cesium.Math.toRadians(opts.rollDeg || 0)
      );
      const modelMatrix = Cesium.Transforms.headingPitchRollToFixedFrame(pos, hpr);
      if (opts.scale && opts.scale !== 1.0) {
        Cesium.Matrix4.multiplyByUniformScale(modelMatrix, opts.scale, modelMatrix);
      }

      const model = await Cesium.Model.fromGltfAsync({
        url: resolved.url,
        modelMatrix,
        allowPicking: opts.allowPicking !== false,
        backFaceCulling: false
      });
      viewer.scene.primitives.add(model);

      const applyState = () => {
        try {
          const gearNode = model.getNode('FSLS_GEAR');
          if (gearNode) gearNode.show = !!opts.gearDown;
        } catch (_) {}
        try {
          if (opts.animate !== false && model.activeAnimations) {
            model.activeAnimations.addAll({ loop: Cesium.ModelAnimationLoop.REPEAT, multiplier: 1.0 });
          }
        } catch (_) {}
      };
      if (model.ready) applyState();
      else model.readyEvent.addEventListener(applyState);

      return { model, meta: resolved };
    },

    /** Introspection getters for FSLS TRACK UI & AI hooks */
    getAirlines: () => AIRLINES.slice(),
    getAirlineMap: () => ({ byIcao: { ...AIRLINE_BY_ICAO }, byIata: { ...AIRLINE_BY_IATA } }),
    getTypecodeMap: () => ({ ...ICAO_TYPECODE_MAP }),
    getAircraftFamilies: () => AIRFRAME_FAMILIES.slice(),
    getCatalog: () => liveriesList.slice(),
    getBaseAirframes: () => Object.values(baseAircraftCatalog),
    isReady: () => indexReady,
    isComplete: () => indexComplete
  };

  global.FslsStudioLdb = FslsStudioLdb;
})(typeof window !== 'undefined' ? window : globalThis);