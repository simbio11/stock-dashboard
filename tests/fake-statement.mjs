// 시험용 도우미: 토스증권 거래내역서와 같은 모양의 가짜 PDF (이름·계좌번호·금액 모두 가짜)
import { deflateSync } from 'node:zlib';

// 글자마다 2바이트 번호를 주고 ToUnicode 표를 만드는, 거래내역서와 같은 방식의 PDF
export function makePdf(pages, { update = false } = {}) {
  const chars = [...new Set(pages.flat().map((c) => c.text).join(''))];
  const code = new Map(chars.map((ch, i) => [ch, i + 1]));
  const hex = (n) => n.toString(16).toUpperCase().padStart(4, '0');
  const enc = (t) => [...t].map((ch) => hex(code.get(ch))).join('');
  const objs = [];
  const add = (body) => { objs.push(body); return objs.length; };
  const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${chars.length} beginbfchar\n${chars.map((ch) => `<${hex(code.get(ch))}> <${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}>`).join('\n')}\nendbfchar\nendcmap\nend\nend`;
  const stream = (dictExtra, data) => {
    const z = deflateSync(Buffer.from(data, 'latin1'));
    return { dict: `<< /Length ${z.length} /Filter /FlateDecode ${dictExtra} >>`, data: z };
  };
  const catalog = add('<< /Type /Catalog /Pages 2 0 R >>');
  const pagesId = add(null);
  const tu = add(stream('', cmap));
  const font = add('<< /Type /Font /Subtype /Type0 /BaseFont /FAKE+Sans /Encoding /Identity-H /ToUnicode 3 0 R >>');
  const kids = [];
  for (const cells of pages) {
    // 굵은 글씨처럼 같은 글자를 여러 번 그리는 줄도 하나 넣는다
    const content = `q\n0 0 0 rg\n${cells.map((c) => `BT\n/F1 7.2 Tf\n1 0 0 1 ${c.x} ${c.y} Tm\n<${enc(c.text)}> Tj\nET`).join('\n')}\nQ`;
    const cs = add(stream('', content));
    const res = add(`<< /Font << /F1 ${font} 0 R >> >>`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.875 595.275] /Contents ${cs} 0 R /Resources ${res} 0 R >>`));
  }
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const parts = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  objs.forEach((o, i) => {
    if (typeof o === 'string') parts.push(Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1'));
    else parts.push(Buffer.from(`${i + 1} 0 obj\n${o.dict}\nstream\n`, 'latin1'), o.data, Buffer.from('\nendstream\nendobj\n', 'latin1'));
  });
  parts.push(Buffer.from(`trailer\n<< /Root ${catalog} 0 R /Size ${objs.length + 1} >>\nstartxref\n0\n%%EOF\n`, 'latin1'));
  if (update) {
    // 전자서명처럼 뒤에 덧붙인 갱신본 (같은 번호의 Catalog를 다시 씀)
    parts.push(Buffer.from(`${catalog} 0 obj\n<< /Type /Catalog /Pages 2 0 R /Perms << >> >>\nendobj\ntrailer\n<< /Root ${catalog} 0 R /Prev 0 >>\nstartxref\n0\n%%EOF\n`, 'latin1'));
  }
  return new Uint8Array(Buffer.concat(parts));
}

// 표 한 줄을 거래내역서 칸 위치처럼 늘어놓는다
const COLS = [57, 106, 156, 300, 345, 385, 430, 480, 520, 560, 600, 650, 700, 740];
const line = (y, cells) => cells.map((text, i) => ({ x: COLS[i] ?? 760 + i, y, text }));
const usdLine = (y, vals) => vals.map((v, i) => ({ x: 380 + i * 50, y, text: `($ ${v})` }));
const isinLine = (y, isin) => [{ x: 156, y, text: `(${isin})` }];
const NAME3 = '가짜 미국 반도체 3배 ETF';
const NAMEQ = '가짜 나스닥 2배 ETF';
export const NAMEX = '모르는 종목 ETF';

export function fakeStatement() {
  const p1 = [
    { x: 700, y: 534, text: '1/2' },
    { x: 57, y: 516, text: '거래내역서' },
    ...line(368, ['성명', '홍길동', '종목', '전체']),
    ...line(348, ['계좌 번호', '000-00-000000', '원화-외화 거래구분', '원화+달러']),
    { x: 57, y: 309, text: '조회 기간' }, { x: 156, y: 309, text: '2026년 11월 1일 ~ 2026년 11월 30일' },
    { x: 57, y: 295, text: '원화 거래내역' }, { x: 700, y: 295, text: '금액단위 : 원' },
    ...line(263, ['거래일자', '거래구분', '종목명(종목코드)', '환율', '거래수량', '거래대금', '정산금액', '단가', '수수료', '거래세', '제세금', '변제/연체합', '잔고', '잔액']),
    ...line(238, ['2026.11.02', '이체입금(토스증권)', '홍길동', '0', '100,000', '100,000', '0', '0', '0', '0', '0', '0', '100,000']),
    ...line(213, ['2026.11.03', '환전원화출금', '1,300.00', '0', '100,000', '100,000', '0', '0', '0', '0', '0', '0', '0']),
    { x: 57, y: 180, text: '달러 거래내역' },
    ...line(150, ['거래일자', '거래구분', '종목명(종목코드)', '환율', '거래수량', '거래대금', '정산금액', '단가', '수수료', '제세금', '변제/연체합', '잔고', '잔액']),
    // 기간 전부터 2주 있던 종목을 1주 더 삼 (잔고 3)
    ...line(125, ['2026.11.04', '구매', NAME3, '1,300.00', '1', '13,000', '13,013', '13,000', '13', '0', '0', '3', '500,000']),
    ...usdLine(118, ['10.00', '10.01', '10.00', '0.01', '0.00', '0.00', '384.62']),
    ...isinLine(115, 'US25459W4583'),
    ...line(95, ['2026.11.05', '판매', NAME3, '1,300.00', '2', '31,200', '31,170', '15,600', '26', '4', '0', '1', '531,170']),
    ...usdLine(88, ['24.00', '23.98', '12.00', '0.02', '0.00', '0.00', '408.59']),
    ...isinLine(85, 'US25459W4583'),
  ];
  const p2 = [
    { x: 700, y: 534, text: '2/2' },
    ...line(500, ['거래일자', '거래구분', '종목명(종목코드)', '환율', '거래수량', '거래대금', '정산금액', '단가', '수수료', '제세금', '변제/연체합', '잔고', '잔액']),
    ...line(475, ['2026.11.10', '구매', NAMEQ, '1,300.00', '10', '650,000', '650,650', '65,000', '650', '0', '0', '10', '0']),
    ...usdLine(468, ['500.00', '500.50', '50.00', '0.50', '0.00', '0.00', '0.00']),
    ...isinLine(465, 'US74347R2067'),
    ...line(445, ['2026.11.11', '구매', NAMEQ, '1,300.00', '10', '780,000', '780,780', '78,000', '780', '0', '0', '20', '0']),
    ...usdLine(438, ['600.00', '600.60', '60.00', '0.60', '0.00', '0.00', '0.00']),
    ...isinLine(435, 'US74347R2067'),
    ...line(415, ['2026.11.12', '판매', NAMEQ, '1,300.00', '5', '455,000', '454,545', '91,000', '455', '0', '0', '15', '0']),
    ...usdLine(408, ['350.00', '349.65', '70.00', '0.35', '0.00', '0.00', '349.65']),
    ...isinLine(405, 'US74347R2067'),
    // 이름에 ISIN이 붙어 있고 표에 없는 종목
    ...line(385, ['2026.11.13', '구매', `${NAMEX}(US0000000001)`, '1,300.00', '4', '52,000', '52,052', '13,000', '52', '0', '0', '4', '0']),
    ...usdLine(378, ['40.00', '40.04', '10.00', '0.04', '0.00', '0.00', '309.61']),
    ...line(355, ['2026.11.14', '외화증권배당금입금', NAME3, '1,300.00', '1', '1,300', '1,300', '0', '0', '0', '0', '0', '0']),
    ...usdLine(348, ['1.00', '1.00', '0.00', '0.00', '0.00', '0.00', '310.61']),
    ...isinLine(345, 'US25459W4583'),
    { x: 57, y: 300, text: '발급일자' }, { x: 156, y: 300, text: '2026년 11월 30일' },
  ];
  return [p1, p2];
}
