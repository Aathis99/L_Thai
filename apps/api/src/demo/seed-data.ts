export const DEMO_POSITIONS = [
  'ผู้บริหาร',
  'Dev',
  'หัวหน้าผลิต',
  'พนักงานปฏิบัติการ',
  'เจ้าหน้าที่ QC',
  'คลังและจัดส่ง',
] as const;

export interface DemoEmployeeDef {
  code: string;
  prefix: string;
  first_name: string;
  last_name: string;
  department: string;
  position: (typeof DEMO_POSITIONS)[number];
}

export const DEMO_EMPLOYEES: readonly DemoEmployeeDef[] = [
  { code: 'DM-001', prefix: 'นาย', first_name: 'ธนากร', last_name: 'จำลองบริหาร', department: 'บริหาร', position: 'ผู้บริหาร' },
  { code: 'DM-002', prefix: 'นาง', first_name: 'ปวีณา', last_name: 'จำลองบริหาร', department: 'บริหาร', position: 'ผู้บริหาร' },
  { code: 'DM-003', prefix: 'นาย', first_name: 'ภัทรพล', last_name: 'พัฒนาระบบ', department: 'เทคโนโลยีสารสนเทศ', position: 'Dev' },
  { code: 'DM-004', prefix: 'นาย', first_name: 'สมชาย', last_name: 'สายดิน', department: 'ฝ่ายผลิต', position: 'หัวหน้าผลิต' },
  { code: 'DM-005', prefix: 'นางสาว', first_name: 'กนกวรรณ', last_name: 'คุมเตา', department: 'ฝ่ายผลิต', position: 'หัวหน้าผลิต' },
  { code: 'DM-006', prefix: 'นาย', first_name: 'วิชัย', last_name: 'โม่ละเอียด', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-007', prefix: 'นาย', first_name: 'อนุชา', last_name: 'ปั๊มไว', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-008', prefix: 'นาย', first_name: 'ประเสริฐ', last_name: 'อัดขึ้นรูป', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-009', prefix: 'นาง', first_name: 'สุภาพร', last_name: 'ชุบสีสวย', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-010', prefix: 'นางสาว', first_name: 'ชุติมา', last_name: 'เคลือบเงา', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-011', prefix: 'นาย', first_name: 'เกรียงไกร', last_name: 'เรียงรางเตา', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-012', prefix: 'นาย', first_name: 'ณรงค์', last_name: 'เผาอุณหภูมิ', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-013', prefix: 'นางสาว', first_name: 'ศิริพร', last_name: 'ติดตาข่าย', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-014', prefix: 'นาง', first_name: 'มาลี', last_name: 'แต่งขอบ', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-015', prefix: 'นาย', first_name: 'ไพโรจน์', last_name: 'ผสมเนื้อดิน', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-016', prefix: 'นาย', first_name: 'สุรศักดิ์', last_name: 'ขนย้ายแผ่น', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-017', prefix: 'นางสาว', first_name: 'นฤมล', last_name: 'ชุบเคลือบ', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-018', prefix: 'นาย', first_name: 'เอกชัย', last_name: 'เตรียมราง', department: 'ฝ่ายผลิต', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-019', prefix: 'นางสาว', first_name: 'อรอุมา', last_name: 'ตรวจคัดเกรด', department: 'ฝ่ายคุณภาพ', position: 'เจ้าหน้าที่ QC' },
  { code: 'DM-020', prefix: 'นาง', first_name: 'พรทิพย์', last_name: 'คัดละเอียด', department: 'ฝ่ายคุณภาพ', position: 'เจ้าหน้าที่ QC' },
  { code: 'DM-021', prefix: 'นางสาว', first_name: 'จิราภรณ์', last_name: 'ตรวจสีผิว', department: 'ฝ่ายคุณภาพ', position: 'เจ้าหน้าที่ QC' },
  { code: 'DM-022', prefix: 'นาย', first_name: 'ธีรพงษ์', last_name: 'ควบคุมคุณภาพ', department: 'ฝ่ายคุณภาพ', position: 'เจ้าหน้าที่ QC' },
  { code: 'DM-023', prefix: 'นางสาว', first_name: 'สุดารัตน์', last_name: 'ตรวจรอยร้าว', department: 'ฝ่ายคุณภาพ', position: 'เจ้าหน้าที่ QC' },
  { code: 'DM-024', prefix: 'นาย', first_name: 'มานพ', last_name: 'คลังสินค้า', department: 'คลังและจัดส่ง', position: 'คลังและจัดส่ง' },
  { code: 'DM-025', prefix: 'นางสาว', first_name: 'รัตนา', last_name: 'ออกใบโอน', department: 'คลังและจัดส่ง', position: 'คลังและจัดส่ง' },
  { code: 'DM-026', prefix: 'นาย', first_name: 'สมพงษ์', last_name: 'บรรจุกล่อง', department: 'คลังและจัดส่ง', position: 'คลังและจัดส่ง' },
  { code: 'DM-027', prefix: 'นาย', first_name: 'ประสิทธิ์', last_name: 'จัดส่งไว', department: 'คลังและจัดส่ง', position: 'คลังและจัดส่ง' },
  { code: 'DM-028', prefix: 'นาง', first_name: 'วรรณา', last_name: 'ตรวจนับคลัง', department: 'คลังและจัดส่ง', position: 'คลังและจัดส่ง' },
  { code: 'DM-029', prefix: 'นาย', first_name: 'อำนาจ', last_name: 'ซ่อมบำรุงเตา', department: 'ซ่อมบำรุง', position: 'พนักงานปฏิบัติการ' },
  { code: 'DM-030', prefix: 'นางสาว', first_name: 'เบญจมาศ', last_name: 'ประสานงานผลิต', department: 'ธุรการผลิต', position: 'คลังและจัดส่ง' },
];

export const DEMO_SUPPLIERS = [
  { name: 'บจก. ดินไทยจำลอง (ลำปาง)', accepting: true },
  { name: 'หจก. เหมืองแร่เหนือจำลอง', accepting: true },
  { name: 'บจก. วัตถุดิบเซรามิกกลาง (สมมติ)', accepting: true },
  { name: 'ร้านดินเก่าหยุดรับเข้า (สมมติ)', accepting: false },
] as const;

export const DEMO_CLAY_COLORS = [
  { code: 'PINK', name: 'ชมพูพาสเทล', notes: 'ดินขาวผสมสีชมพูอ่อน (ข้อมูลจำลอง)' },
  { code: 'IVORY', name: 'ครีมงาช้าง', notes: 'ดินขาวผสมสีครีมอ่อน (ข้อมูลจำลอง)' },
  { code: 'SLATE', name: 'เทาหินอ่อน', notes: 'ดินขาวผสมสีเทาอ่อน (ข้อมูลจำลอง)' },
  { code: 'SAGE', name: 'เขียวเซลาดอน', notes: 'ดินขาวผสมสีเขียวอ่อน (ข้อมูลจำลอง)' },
] as const;

export interface DemoColorDef {
  name: string;
  note: string;
  atmosphere: 'O' | 'R';
  tempMin: number;
  tempMax: number;
  rgb: [number, number, number];
}

export const DEMO_COLORS: readonly DemoColorDef[] = [
  { name: 'DM-01 ขาวมุกเงา', note: 'เคลือบเงาขาวมุก (จำลอง)', atmosphere: 'O', tempMin: 1200, tempMax: 1220, rgb: [244, 242, 236] },
  { name: 'DM-02 ครีมวานิลลา', note: 'เคลือบซาตินครีม (จำลอง)', atmosphere: 'O', tempMin: 1200, tempMax: 1220, rgb: [236, 223, 198] },
  { name: 'DM-03 เขียวหยกใส', note: 'เคลือบใสเขียวหยก (จำลอง)', atmosphere: 'R', tempMin: 1220, tempMax: 1240, rgb: [82, 148, 122] },
  { name: 'DM-04 เขียวศิลาดล', note: 'เคลือบแตกลายงา (จำลอง)', atmosphere: 'R', tempMin: 1230, tempMax: 1250, rgb: [122, 165, 146] },
  { name: 'DM-05 น้ำเงินโคบอลต์', note: 'เคลือบเข้มเงา (จำลอง)', atmosphere: 'O', tempMin: 1200, tempMax: 1220, rgb: [38, 76, 138] },
  { name: 'DM-06 ฟ้าครามทะเล', note: 'เคลือบไล่เฉดฟ้า (จำลอง)', atmosphere: 'O', tempMin: 1200, tempMax: 1220, rgb: [68, 134, 174] },
  { name: 'DM-07 เทอร์ควอยซ์ใส', note: 'เคลือบสระว่ายน้ำ (จำลอง)', atmosphere: 'O', tempMin: 1190, tempMax: 1210, rgb: [44, 166, 164] },
  { name: 'DM-08 เหลืองมัสตาร์ด', note: 'เคลือบด้านอุ่น (จำลอง)', atmosphere: 'O', tempMin: 1180, tempMax: 1200, rgb: [212, 164, 58] },
  { name: 'DM-09 ส้มดินเผา', note: 'เคลือบโทนอบอุ่น (จำลอง)', atmosphere: 'O', tempMin: 1180, tempMax: 1200, rgb: [198, 102, 62] },
  { name: 'DM-10 แดงทับทิม', note: 'เคลือบเงาเข้ม (จำลอง)', atmosphere: 'R', tempMin: 1230, tempMax: 1250, rgb: [158, 46, 52] },
  { name: 'DM-11 ชมพูกุหลาบอ่อน', note: 'เคลือบพาสเทล (จำลอง)', atmosphere: 'O', tempMin: 1180, tempMax: 1200, rgb: [224, 166, 174] },
  { name: 'DM-12 น้ำตาลกาแฟ', note: 'เคลือบด้าน (จำลอง)', atmosphere: 'R', tempMin: 1220, tempMax: 1240, rgb: [108, 76, 56] },
  { name: 'DM-13 เทาควันบุหรี่', note: 'เคลือบซาตินเทา (จำลอง)', atmosphere: 'R', tempMin: 1220, tempMax: 1240, rgb: [134, 140, 144] },
  { name: 'DM-14 ดำชาร์โคลด้าน', note: 'เคลือบด้านเข้ม (จำลอง)', atmosphere: 'O', tempMin: 1200, tempMax: 1220, rgb: [46, 48, 52] },
  { name: 'DM-15 เขียวมะกอก', note: 'เคลือบผิวธรรมชาติ (จำลอง)', atmosphere: 'R', tempMin: 1220, tempMax: 1240, rgb: [116, 128, 74] },
  { name: 'DM-16 ฟ้าหมอกอ่อน', note: 'เคลือบซาตินเย็น (จำลอง)', atmosphere: 'O', tempMin: 1200, tempMax: 1220, rgb: [176, 198, 212] },
];

export const DEMO_BOXES = [
  { code: 'BX-S', name: 'กล่องเล็ก S (20×20×15)', width_cm: 20, length_cm: 20, height_cm: 15, note: 'สำหรับกระเบื้องขนาดเล็ก/ติดตาข่าย' },
  { code: 'BX-M1', name: 'กล่องกลาง M1 (25×25×18)', width_cm: 25, length_cm: 25, height_cm: 18, note: 'สำหรับกระเบื้อง 4×4 นิ้ว' },
  { code: 'BX-M2', name: 'กล่องกลาง M2 (30×22×18)', width_cm: 30, length_cm: 22, height_cm: 18, note: 'สำหรับกระเบื้องสี่เหลี่ยมผืนผ้า' },
  { code: 'BX-L1', name: 'กล่องใหญ่ L1 (35×35×20)', width_cm: 35, length_cm: 35, height_cm: 20, note: 'สำหรับกระเบื้อง 6×6 และหกเหลี่ยม' },
  { code: 'BX-L2', name: 'กล่องใหญ่ L2 (40×26×20)', width_cm: 40, length_cm: 26, height_cm: 20, note: 'สำหรับกระเบื้องแผ่นยาว/ก้างปลา' },
  { code: 'BX-XL', name: 'กล่องส่งออก XL (42×32×22)', width_cm: 42, length_cm: 32, height_cm: 22, note: 'กล่องหนา 5 ชั้นสำหรับส่งออก' },
] as const;

export interface DemoProductDef {
  code: string;
  name: string;
  shape: string;
  size_1: number;
  size_2: number;
  size_unit: 'inch' | 'cm';
  thickness_mm: number;
  mounting_type: 'mesh' | null;
  body_name: string;
  pieces_per_rack: number;
  pieces_per_sqm: number;
  rest_days: number;
  recommend_bisque: boolean;
  box_index: number;
  pieces_per_box_domestic: number;
  pieces_per_box_export: number;
  rgb: [number, number, number];
}

export const DEMO_PRODUCTS: readonly DemoProductDef[] = [
  { code: 'DM-SQ44', name: '4×4 นิ้ว สี่เหลี่ยมมาตรฐาน', shape: 'สี่เหลี่ยมจัตุรัส', size_1: 4, size_2: 4, size_unit: 'inch', thickness_mm: 9, mounting_type: null, body_name: 'แบบปั๊ม 4×4 มาตรฐาน', pieces_per_rack: 100, pieces_per_sqm: 100, rest_days: 0, recommend_bisque: false, box_index: 1, pieces_per_box_domestic: 50, pieces_per_box_export: 45, rgb: [215, 198, 178] },
  { code: 'DM-SQ66', name: '6×6 นิ้ว สี่เหลี่ยมใหญ่', shape: 'สี่เหลี่ยมจัตุรัส', size_1: 6, size_2: 6, size_unit: 'inch', thickness_mm: 10, mounting_type: null, body_name: 'แบบปั๊ม 6×6 มาตรฐาน', pieces_per_rack: 50, pieces_per_sqm: 44, rest_days: 0, recommend_bisque: false, box_index: 3, pieces_per_box_domestic: 30, pieces_per_box_export: 25, rgb: [198, 180, 162] },
  { code: 'DM-RT26', name: '2×6 นิ้ว ซับเวย์เรียบ', shape: 'สี่เหลี่ยมผืนผ้า', size_1: 2, size_2: 6, size_unit: 'inch', thickness_mm: 9, mounting_type: null, body_name: 'แบบปั๊ม 2×6 ซับเวย์', pieces_per_rack: 120, pieces_per_sqm: 130, rest_days: 0, recommend_bisque: false, box_index: 2, pieces_per_box_domestic: 60, pieces_per_box_export: 55, rgb: [224, 218, 210] },
  { code: 'DM-RT38', name: '3×8 นิ้ว ผืนผ้าขอบมน', shape: 'สี่เหลี่ยมผืนผ้า', size_1: 3, size_2: 8, size_unit: 'inch', thickness_mm: 10, mounting_type: null, body_name: 'แบบปั๊ม 3×8 ขอบมน', pieces_per_rack: 80, pieces_per_sqm: 66, rest_days: 0, recommend_bisque: false, box_index: 4, pieces_per_box_domestic: 40, pieces_per_box_export: 36, rgb: [186, 168, 152] },
  { code: 'DM-HX4', name: 'หกเหลี่ยม 4 นิ้ว', shape: 'หกเหลี่ยม', size_1: 4, size_2: 4, size_unit: 'inch', thickness_mm: 9, mounting_type: null, body_name: 'แบบปั๊ม หกเหลี่ยม 4 นิ้ว', pieces_per_rack: 100, pieces_per_sqm: 115, rest_days: 0, recommend_bisque: false, box_index: 3, pieces_per_box_domestic: 50, pieces_per_box_export: 45, rgb: [174, 186, 178] },
  { code: 'DM-MS11', name: '1×1 นิ้ว โมเสกติดตาข่าย', shape: 'สี่เหลี่ยมจัตุรัส', size_1: 1, size_2: 1, size_unit: 'inch', thickness_mm: 7, mounting_type: 'mesh', body_name: 'แบบปั๊ม 1×1 ติดตาข่าย', pieces_per_rack: 200, pieces_per_sqm: 144, rest_days: 0, recommend_bisque: true, box_index: 0, pieces_per_box_domestic: 100, pieces_per_box_export: 90, rgb: [130, 178, 176] },
  { code: 'DM-MS22', name: '2×2 นิ้ว กระเบื้องสระติดตาข่าย', shape: 'สี่เหลี่ยมจัตุรัส', size_1: 2, size_2: 2, size_unit: 'inch', thickness_mm: 8, mounting_type: 'mesh', body_name: 'แบบปั๊ม 2×2 ติดตาข่าย', pieces_per_rack: 150, pieces_per_sqm: 100, rest_days: 0, recommend_bisque: true, box_index: 0, pieces_per_box_domestic: 80, pieces_per_box_export: 72, rgb: [92, 152, 174] },
  { code: 'DM-MSHX', name: 'หกเหลี่ยมเล็ก 2 นิ้ว ติดตาข่าย', shape: 'หกเหลี่ยม', size_1: 2, size_2: 2, size_unit: 'inch', thickness_mm: 8, mounting_type: 'mesh', body_name: 'แบบปั๊ม หกเหลี่ยม 2 นิ้วตาข่าย', pieces_per_rack: 160, pieces_per_sqm: 120, rest_days: 0, recommend_bisque: true, box_index: 0, pieces_per_box_domestic: 80, pieces_per_box_export: 75, rgb: [156, 176, 146] },
  { code: 'DM-FS3', name: 'เกล็ดปลา 3 นิ้ว (แนะนำบรีส)', shape: 'เกล็ดปลา', size_1: 3, size_2: 3, size_unit: 'inch', thickness_mm: 9, mounting_type: null, body_name: 'แบบปั๊ม เกล็ดปลา 3 นิ้ว', pieces_per_rack: 100, pieces_per_sqm: 140, rest_days: 0, recommend_bisque: true, box_index: 1, pieces_per_box_domestic: 60, pieces_per_box_export: 50, rgb: [112, 154, 168] },
  { code: 'DM-LT44', name: '4×4 นิ้ว ผิวธรรมชาติไม่เคลือบ', shape: 'สี่เหลี่ยมจัตุรัส', size_1: 4, size_2: 4, size_unit: 'inch', thickness_mm: 11, mounting_type: null, body_name: 'แบบปั๊ม 4×4 ผิวธรรมชาติ', pieces_per_rack: 90, pieces_per_sqm: 100, rest_days: 0, recommend_bisque: false, box_index: 1, pieces_per_box_domestic: 45, pieces_per_box_export: 40, rgb: [176, 118, 86] },
  { code: 'DM-LT66', name: '6×6 นิ้ว ผิวศิลาแลงไม่เคลือบ', shape: 'สี่เหลี่ยมจัตุรัส', size_1: 6, size_2: 6, size_unit: 'inch', thickness_mm: 12, mounting_type: null, body_name: 'แบบปั๊ม 6×6 ศิลาแลง', pieces_per_rack: 50, pieces_per_sqm: 44, rest_days: 0, recommend_bisque: false, box_index: 3, pieces_per_box_domestic: 25, pieces_per_box_export: 20, rgb: [158, 102, 74] },
  { code: 'DM-WV28', name: '2×8 นิ้ว ลายคลื่นนูน', shape: 'สี่เหลี่ยมผืนผ้า', size_1: 2, size_2: 8, size_unit: 'inch', thickness_mm: 10, mounting_type: null, body_name: 'แบบปั๊ม 2×8 ลายคลื่น', pieces_per_rack: 100, pieces_per_sqm: 98, rest_days: 0, recommend_bisque: true, box_index: 4, pieces_per_box_domestic: 50, pieces_per_box_export: 45, rgb: [196, 206, 212] },
];

export const DEMO_CUSTOMERS = [
  'บจก. สยามดีไซน์เฮาส์ (สมมติ)',
  'โครงการ วิลล่าทะเลใต้ (สมมติ)',
  'โรงแรม ร่มไม้รีสอร์ท (สมมติ)',
  'บจก. เซรามิกโมเดิร์น กทม. (สมมติ)',
  'หจก. ตกแต่งภายในเหนือ (สมมติ)',
  'โครงการ คาเฟ่กลางสวน (สมมติ)',
] as const;

export const DEMO_DESTINATIONS = [
  'สำนักงานกรุงเทพฯ PLANT 1 (สมมติ)',
  'โชว์รูมสาขาราชพฤกษ์ (สมมติ)',
  'คลังกระจายสินค้าเชียงใหม่ (สมมติ)',
  'โครงการวิลล่าภูเก็ต (สมมติ)',
] as const;

export const DEMO_CARRIERS = [
  'ขนส่งเหนือด่วน (สมมติ)',
  'รถบรรทุกบริษัท #01',
  'โลจิสติกส์ไทยกลาง (สมมติ)',
] as const;

export const DEMO_DEFECTS = [
  'ร้าวหลัง',
  'ฟอง',
  'บิ่น',
  'หยด',
  'หัก',
  'งอ',
  'เศษชุบ',
  'สีเพี้ยน',
] as const;

export const DEMO_STOCK_CATEGORIES = [
  { code: 'DM-FUEL', name: 'เชื้อเพลิงและแก๊สเตาเผา' },
  { code: 'DM-CHEM', name: 'น้ำยาเคลือบและสารเคมี' },
  { code: 'DM-PACK', name: 'วัสดุบรรจุภัณฑ์' },
  { code: 'DM-PART', name: 'อะไหล่เครื่องโม่และเตา' },
] as const;

export const DEMO_STOCK_ITEMS = [
  { catIndex: 0, code: 'DM-LPG-48', name: 'แก๊ส LPG ถังใหญ่ 48 กก.', unit: 'ถัง', opening: 36, min: 20, consume: 22 }, // 14 <= 20 (low!)
  { catIndex: 0, code: 'DM-OIL-HYD', name: 'น้ำมันไฮดรอลิกเครื่องปั๊ม', unit: 'ลิตร', opening: 80, min: 25, consume: 35 },
  { catIndex: 0, code: 'DM-OIL-GEAR', name: 'น้ำมันเกียร์เครื่องโม่', unit: 'ลิตร', opening: 20, min: 15, consume: 20 }, // 0 <= 15 (out!)
  { catIndex: 1, code: 'DM-GLZ-BASE', name: 'ผงเคลือบใสฐานหลัก', unit: 'กก.', opening: 450, min: 120, consume: 180 },
  { catIndex: 1, code: 'DM-GLZ-MAT', name: 'ผงเคลือบด้านมาตรฐาน', unit: 'กก.', opening: 260, min: 100, consume: 195 }, // 65 <= 100 (low!)
  { catIndex: 1, code: 'DM-PIG-COB', name: 'แม่สีโคบอลต์ออกไซด์', unit: 'กก.', opening: 45, min: 10, consume: 12 },
  { catIndex: 2, code: 'DM-MESH-30', name: 'แผ่นตาข่ายไฟเบอร์ 30×30 ซม.', unit: 'แผ่น', opening: 2500, min: 600, consume: 900 },
  { catIndex: 2, code: 'DM-GLUE-MS', name: 'กาวติดตาข่ายกระเบื้อง', unit: 'ถัง', opening: 30, min: 12, consume: 10 },
  { catIndex: 2, code: 'DM-TAPE-48', name: 'เทปใสปิดกล่อง 48 มม.', unit: 'ม้วน', opening: 180, min: 50, consume: 75 },
  { catIndex: 2, code: 'DM-FOAM-SH', name: 'แผ่นโฟมกันกระแทก', unit: 'ม้วน', opening: 40, min: 15, consume: 12 },
  { catIndex: 3, code: 'DM-CONE-05', name: 'โคนวัดอุณหภูมิ เบอร์ 0.5', unit: 'กล่อง', opening: 24, min: 8, consume: 10 },
  { catIndex: 3, code: 'DM-NOZ-SP', name: 'หัวฉีดสเปรย์เคลือบ 1.8 มม.', unit: 'ชิ้น', opening: 16, min: 6, consume: 5 },
] as const;
