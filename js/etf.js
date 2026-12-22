// ETF 목록: 단기채(현금처럼), 레버리지 배수, 그 밖에 흔한 것. 다른 모듈을 부르지 않는 잎 파일이다.

// 현금처럼 쓰는 단기채 ETF (VAL 손절도, 평단 손절도 걸지 않는다)
export const CASH_LIKE = new Set(['SGOV', 'BIL', 'SHV', 'USFR', 'TFLO', 'BILS', 'SCHO']);

// 레버리지·인버스 ETF 배수 (기초지수 대비)
export const LEVERAGE = {
  QLD: 2, TQQQ: 3, SSO: 2, UPRO: 3, SPXL: 3, SOXL: 3, TECL: 3, USD: 2, ROM: 2, NVDL: 2, NVDU: 2, TSLL: 2, FNGU: 3, UDOW: 3, TNA: 3, URTY: 3,
  SQQQ: -3, QID: -2, PSQ: -1, SH: -1, SDS: -2, SPXU: -3, SOXS: -3,
};

// 이름표(names.js)에 'ETF'라고 안 적힌 것들
export const OTHER_ETF = new Set(['QQQM', 'ONEQ', 'IVV', 'SPLG', 'SPYM', 'VTI', 'VT', 'VXUS', 'VEA', 'EEM', 'DIA', 'IWM', 'SCHD', 'VIG', 'VYM', 'JEPI', 'JEPQ', 'SOXX', 'SMH', 'XLK', 'XLE', 'XLF', 'XLV', 'ARKK', 'VNQ', 'BND', 'AGG', 'HYG', 'LQD', 'IEF', 'SHY', 'GLDM', 'IAU', 'SLV', 'USO', 'FBTC', 'ETHA']);
