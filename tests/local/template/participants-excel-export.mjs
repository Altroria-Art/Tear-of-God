import assert from 'node:assert/strict'
import * as XLSX from 'xlsx'
import {
  buildCommunityExcelWorkbook,
  getExportFilename,
  sanitizeFilenamePart,
  getFacultyShortName,
  getMajorShortName,
} from '../../../src/lib/export/communityExcelExport.js'

console.log('Testing Community Participants Excel export...')

const mockTemplate = {
  id: 'tpl-101',
  title: 'ร้านกาแฟใน มหาวิทยาลัยพะเยา',
}

const mockParticipantOptions = [
  {
    user_id: 'user-001',
    username: 'มะเหมี่ยว',
    faculty: 'คณะเทคโนโลยีสารสนเทศและการสื่อสาร',
    major: 'สาขาวิชาวิศวกรรมซอฟต์แวร์',
    year: '67',
  },
  {
    user_id: 'user-002',
    username: 'สมชาย',
    faculty: 'คณะวิศวกรรมศาสตร์',
    major: 'สาขาวิชาวิศวกรรมคอมพิวเตอร์',
    year: '66',
  },
]

const mockDisplayTiers = [
  {
    label: 'S',
    color: '#ef4444',
    items: [{ name: 'Cafe Amazon' }, { name: 'Inthanin' }],
  },
  {
    label: 'A',
    color: '#f97316',
    items: [{ name: 'All Cafe' }],
  },
]

// ─────────────────────────────────────────────────────────────
// Test 1: เลือก participant -> Excel มีชื่อ + คณะ + สาขา + ปี
// ─────────────────────────────────────────────────────────────
console.log('Running Test 1: เลือก participant -> Excel มีชื่อ + คณะ + สาขา + ปี...')
{
  const { wb, ws, filename } = buildCommunityExcelWorkbook(XLSX, {
    template: mockTemplate,
    participantOptions: mockParticipantOptions,
    participantFilter: 'user-001',
    facultyFilter: 'คณะเทคโนโลยีสารสนเทศและการสื่อสาร',
    majorFilter: 'สาขาวิชาวิศวกรรมซอฟต์แวร์',
    yearFilter: '67',
    displayTiers: mockDisplayTiers,
  })

  assert(wb, 'Workbook must be created')
  assert(ws, 'Worksheet must be created')

  // Check metadata rows (rows 0-4)
  assert.equal(ws['A1']?.v, 'Template', 'A1 label must be Template')
  assert.equal(ws['B1']?.v, 'ร้านกาแฟใน มหาวิทยาลัยพะเยา', 'B1 must be template title')

  assert.equal(ws['A2']?.v, 'Participant', 'A2 label must be Participant')
  assert.equal(ws['B2']?.v, 'มะเหมี่ยว', 'B2 must be username (NOT user_id user-001)')

  assert.equal(ws['A3']?.v, 'Faculty', 'A3 label must be Faculty')
  assert.equal(ws['B3']?.v, 'คณะเทคโนโลยีสารสนเทศและการสื่อสาร', 'B3 must be faculty name')

  assert.equal(ws['A4']?.v, 'Major', 'A4 label must be Major')
  assert.equal(ws['B4']?.v, 'สาขาวิชาวิศวกรรมซอฟต์แวร์', 'B4 must be major name')

  assert.equal(ws['A5']?.v, 'Academic Year', 'A5 label must be Academic Year')
  assert.equal(ws['B5']?.v, '67', 'B5 must be academic year 67')

  // Check blank row (row 5: A6/B6 empty or undefined)
  assert(!ws['A6']?.v, 'Row 6 (A6) must be blank row before table')
  assert(!ws['B6']?.v, 'Row 6 (B6) must be blank row before table')

  // Check table header row (row 6: A7:B7)
  assert.equal(ws['A7']?.v, 'Tier', 'A7 must be Tier header')
  assert.equal(ws['B7']?.v, 'Items', 'B7 must be Items header')

  // Check tier data rows (row 7+: A8:B8, A9:B9)
  assert.equal(ws['A8']?.v, 'S', 'A8 must be tier label S')
  assert.equal(ws['B8']?.v, 'Cafe Amazon, Inthanin', 'B8 must be item names')
  assert.equal(ws['A9']?.v, 'A', 'A9 must be tier label A')
  assert.equal(ws['B9']?.v, 'All Cafe', 'B9 must be item names')

  // Check styling
  // Metadata labels bold
  assert.equal(ws['A1']?.s?.font?.bold, true, 'A1 must be bold')
  assert.equal(ws['A2']?.s?.font?.bold, true, 'A2 must be bold')
  assert.equal(ws['A3']?.s?.font?.bold, true, 'A3 must be bold')
  assert.equal(ws['A4']?.s?.font?.bold, true, 'A4 must be bold')
  assert.equal(ws['A5']?.s?.font?.bold, true, 'A5 must be bold')

  // Table header bold
  assert.equal(ws['A7']?.s?.font?.bold, true, 'A7 must be bold')
  assert.equal(ws['B7']?.s?.font?.bold, true, 'B7 must be bold')

  // Tier color fill
  assert.equal(ws['A8']?.s?.font?.bold, true, 'A8 tier label must be bold')
  assert.equal(ws['A8']?.s?.fill?.fgColor?.rgb, 'FFEF4444', 'A8 must have tier color #ef4444')
  assert.equal(ws['A9']?.s?.fill?.fgColor?.rgb, 'FFF97316', 'A9 must have tier color #f97316')

  // Column width
  assert(ws['!cols']?.[0]?.wch >= 16, 'Column A must be wide enough for labels')
  assert(ws['!cols']?.[1]?.wch >= 60, 'Column B must be wide enough for faculty/major/items')

  // Filename contains participant name and major
  assert(filename.includes('มะเหมี่ยว'), `Filename must include username: ${filename}`)
  assert(filename.includes('วิศวกรรมซอฟต์แวร์'), `Filename must include major: ${filename}`)
  assert(filename.includes('67'), `Filename must include year: ${filename}`)
  assert(!filename.includes('user-001'), `Filename must NOT include user_id: ${filename}`)
  console.log('✔ Test 1 passed! Filename:', filename)
}

// ─────────────────────────────────────────────────────────────
// Test 2: Avg + filters -> แสดง Avg + filter ทั้งหมด
// ─────────────────────────────────────────────────────────────
console.log('Running Test 2: Avg + filters -> แสดง Avg + filter ทั้งหมด...')
{
  const { ws, filename } = buildCommunityExcelWorkbook(XLSX, {
    template: mockTemplate,
    participantOptions: mockParticipantOptions,
    participantFilter: '', // empty = Avg
    facultyFilter: 'คณะเทคโนโลยีสารสนเทศและการสื่อสาร',
    majorFilter: 'สาขาวิชาวิศวกรรมซอฟต์แวร์',
    yearFilter: '67',
    displayTiers: mockDisplayTiers,
  })

  // Check metadata
  assert.equal(ws['A2']?.v, 'Participant', 'A2 label must be Participant')
  assert.equal(ws['B2']?.v, 'Avg', 'B2 must show Avg when participantFilter is empty')

  assert.equal(ws['A3']?.v, 'Faculty', 'A3 label must be Faculty')
  assert.equal(ws['B3']?.v, 'คณะเทคโนโลยีสารสนเทศและการสื่อสาร', 'B3 must show filtered faculty')

  assert.equal(ws['A4']?.v, 'Major', 'A4 label must be Major')
  assert.equal(ws['B4']?.v, 'สาขาวิชาวิศวกรรมซอฟต์แวร์', 'B4 must show filtered major')

  assert.equal(ws['A5']?.v, 'Academic Year', 'A5 label must be Academic Year')
  assert.equal(ws['B5']?.v, '67', 'B5 must show filtered year 67')

  // Filename for Avg + filters
  assert(filename.includes('avg'), `Filename must include avg: ${filename}`)
  assert(filename.includes('ICT'), `Filename must include ICT: ${filename}`)
  assert(filename.includes('วิศวกรรมซอฟต์แวร์'), `Filename must include major: ${filename}`)
  assert(filename.includes('67'), `Filename must include year: ${filename}`)
  console.log('✔ Test 2 passed! Filename:', filename)
}

// ─────────────────────────────────────────────────────────────
// Test 3: All -> metadata แสดง All ถูกต้อง
// ─────────────────────────────────────────────────────────────
console.log('Running Test 3: All -> metadata แสดง All ถูกต้อง...')
{
  const { ws, filename } = buildCommunityExcelWorkbook(XLSX, {
    template: mockTemplate,
    participantOptions: mockParticipantOptions,
    participantFilter: '',
    facultyFilter: '',
    majorFilter: '',
    yearFilter: '',
    displayTiers: mockDisplayTiers,
  })

  assert.equal(ws['B2']?.v, 'Avg', 'Participant must be Avg')
  assert.equal(ws['B3']?.v, 'All', 'Faculty must be All when unselected')
  assert.equal(ws['B4']?.v, 'All', 'Major must be All when unselected')
  assert.equal(ws['B5']?.v, 'All', 'Academic Year must be All when unselected')

  assert(filename.includes('avg'), `Filename must include avg: ${filename}`)
  assert(!filename.includes('All'), `Filename should omit All filters: ${filename}`)
  console.log('✔ Test 3 passed! Filename:', filename)
}

// ─────────────────────────────────────────────────────────────
// Test 4: filename ไม่มีอักขระต้องห้าม
// ─────────────────────────────────────────────────────────────
console.log('Running Test 4: filename ไม่มีอักขระต้องห้าม...')
{
  const forbiddenCharsRegex = /[/\\:*?"<>|]/

  const edgeCases = [
    {
      template: { title: 'คาเฟ่/2026: The "Best" <Coffee>? *Yes* | No' },
      participantName: 'user/test\\name:with*bad?chars"here<and>there|pipe',
      faculty: 'คณะเทคโนโลยีสารสนเทศและการสื่อสาร',
      major: 'สาขาวิชาวิศวกรรมซอฟต์แวร์',
      year: '67',
    },
    {
      template: { title: 'Very Long Title That Exceeds Normal Limits '.repeat(5) },
      participantName: 'SuperLongUsernameThatMightOverflowTheSystemFilenameLimit'.repeat(3),
      faculty: 'คณะเกษตรศาสตร์และทรัพยากรธรรมชาติ',
      major: 'สาขาวิชาเทคโนโลยีนวัตกรรมการประมง',
      year: '65',
    },
    {
      template: { title: 'Special $#@!%^&()_+ Characters' },
      participantName: 'Avg',
      faculty: '',
      major: '',
      year: '',
    },
  ]

  for (const tc of edgeCases) {
    const filename = getExportFilename(tc)
    assert(!forbiddenCharsRegex.test(filename), `Filename contains forbidden characters: ${filename}`)
    assert(filename.endsWith('.xlsx'), `Filename must end with .xlsx: ${filename}`)
    assert(filename.length <= 120, `Filename must not be excessively long (${filename.length}): ${filename}`)
  }

  // Also test sanitizeFilenamePart, getFacultyShortName, and getMajorShortName helpers directly
  const sanitized = sanitizeFilenamePart('a/b\\c:d*e?f"g<h>i|j')
  assert.equal(sanitized, 'abcdefghij', 'All forbidden characters must be removed')

  assert.equal(getFacultyShortName('คณะเทคโนโลยีสารสนเทศและการสื่อสาร'), 'ICT')
  assert.equal(getMajorShortName('สาขาวิชาวิศวกรรมซอฟต์แวร์'), 'วิศวกรรมซอฟต์แวร์')

  console.log('✔ Test 4 passed!')
}

// ─────────────────────────────────────────────────────────────
// Test 5: Participant = All -> วาง User A, User B, User C ในแนวตั้ง (เรียงลงมาข้างล่าง)
// ─────────────────────────────────────────────────────────────
console.log('Running Test 5: Participant = All -> วาง User A, User B, User C แนวตั้ง (เรียงลงมาข้างล่าง)...')
{
  const mockParticipantsMulti = [
    {
      user_id: 'user-001',
      username: 'มะเหมี่ยว',
      faculty: 'คณะเทคโนโลยีสารสนเทศและการสื่อสาร',
      major: 'สาขาวิชาวิศวกรรมซอฟต์แวร์',
      year: '67',
      ranking_items: [
        { item_name: 'Cafe Amazon', tier: 'S', position: 0 },
        { item_name: 'Inthanin', tier: 'S', position: 1 },
        { item_name: 'All Cafe', tier: 'A', position: 0 },
      ],
    },
    {
      user_id: 'user-002',
      username: 'สมชาย',
      faculty: 'คณะวิศวกรรมศาสตร์',
      major: 'สาขาวิชาวิศวกรรมคอมพิวเตอร์',
      year: '66',
      ranking_items: [
        { item_name: 'Starbucks', tier: 'S', position: 0 },
        { item_name: 'Inthanin', tier: 'A', position: 0 },
      ],
    },
    {
      user_id: 'user-003',
      username: 'กานดา',
      faculty: 'คณะบริหารธุรกิจและนิเทศศาสตร์',
      major: 'สาขาวิชาการตลาด',
      year: '65',
      ranking_items: [
        { item_name: 'True Coffee', tier: 'A', position: 0 },
        { item_name: 'All Cafe', tier: 'B', position: 0 },
      ],
    },
  ]

  const mockTiersWithB = [
    ...mockDisplayTiers,
    { label: 'B', color: '#eab308', items: [] },
  ]

  const { wb, ws, filename } = buildCommunityExcelWorkbook(XLSX, {
    template: mockTemplate,
    participantFilter: 'all',
    facultyFilter: '',
    majorFilter: '',
    yearFilter: '',
    displayTiers: mockTiersWithB,
    filteredRankings: mockParticipantsMulti,
  })

  assert(wb, 'Workbook must be created')
  assert(ws, 'Worksheet must be created')

  // ผู้ใช้เรียงตาม username ต่อลงมาข้างล่าง: กานดา (Block 0), มะเหมี่ยว (Block 1), สมชาย (Block 2)
  // ── Block 0: กานดา (Rows 1 - 10) ──
  assert.equal(ws['A1']?.v, 'Template')
  assert.equal(ws['B1']?.v, 'ร้านกาแฟใน มหาวิทยาลัยพะเยา')
  assert.equal(ws['A2']?.v, 'Participant')
  assert.equal(ws['B2']?.v, 'กานดา')
  assert.equal(ws['A3']?.v, 'Faculty')
  assert.equal(ws['B3']?.v, 'คณะบริหารธุรกิจและนิเทศศาสตร์')
  assert.equal(ws['A4']?.v, 'Major')
  assert.equal(ws['B4']?.v, 'สาขาวิชาการตลาด')
  assert.equal(ws['A5']?.v, 'Academic Year')
  assert.equal(ws['B5']?.v, '65')
  assert(!ws['A6']?.v, 'Row 6 must be blank spacer')
  assert.equal(ws['A7']?.v, 'Tier')
  assert.equal(ws['B7']?.v, 'Items')
  assert.equal(ws['A8']?.v, 'S')
  assert.equal(ws['B8']?.v, '-', 'กานดา ไม่มีไอเทมใน S')
  assert.equal(ws['A9']?.v, 'A')
  assert.equal(ws['B9']?.v, 'True Coffee')
  assert.equal(ws['A10']?.v, 'B')
  assert.equal(ws['B10']?.v, 'All Cafe')

  // ── Spacer rows (แถว 11, 12 ระหว่าง Block 0 กับ Block 1) ──
  assert(!ws['A11']?.v, 'Row 11 must be blank spacer')
  assert(!ws['A12']?.v, 'Row 12 must be blank spacer')

  // ── Block 1: มะเหมี่ยว (Rows 13 - 22) ──
  assert.equal(ws['A13']?.v, 'Template')
  assert.equal(ws['B13']?.v, 'ร้านกาแฟใน มหาวิทยาลัยพะเยา')
  assert.equal(ws['A14']?.v, 'Participant')
  assert.equal(ws['B14']?.v, 'มะเหมี่ยว')
  assert.equal(ws['A15']?.v, 'Faculty')
  assert.equal(ws['B15']?.v, 'คณะเทคโนโลยีสารสนเทศและการสื่อสาร')
  assert.equal(ws['A16']?.v, 'Major')
  assert.equal(ws['B16']?.v, 'สาขาวิชาวิศวกรรมซอฟต์แวร์')
  assert.equal(ws['A17']?.v, 'Academic Year')
  assert.equal(ws['B17']?.v, '67')
  assert(!ws['A18']?.v, 'Row 18 must be blank spacer')
  assert.equal(ws['A19']?.v, 'Tier')
  assert.equal(ws['B19']?.v, 'Items')
  assert.equal(ws['A20']?.v, 'S')
  assert.equal(ws['B20']?.v, 'Cafe Amazon, Inthanin')
  assert.equal(ws['A21']?.v, 'A')
  assert.equal(ws['B21']?.v, 'All Cafe')
  assert.equal(ws['A22']?.v, 'B')
  assert.equal(ws['B22']?.v, '-', 'มะเหมี่ยว ไม่มีไอเทมใน B')

  // ── Spacer rows (แถว 23, 24 ระหว่าง Block 1 กับ Block 2) ──
  assert(!ws['A23']?.v, 'Row 23 must be blank spacer')
  assert(!ws['A24']?.v, 'Row 24 must be blank spacer')

  // ── Block 2: สมชาย (Rows 25 - 34) ──
  assert.equal(ws['A25']?.v, 'Template')
  assert.equal(ws['B25']?.v, 'ร้านกาแฟใน มหาวิทยาลัยพะเยา')
  assert.equal(ws['A26']?.v, 'Participant')
  assert.equal(ws['B26']?.v, 'สมชาย')
  assert.equal(ws['A27']?.v, 'Faculty')
  assert.equal(ws['B27']?.v, 'คณะวิศวกรรมศาสตร์')
  assert.equal(ws['A28']?.v, 'Major')
  assert.equal(ws['B28']?.v, 'สาขาวิชาวิศวกรรมคอมพิวเตอร์')
  assert.equal(ws['A29']?.v, 'Academic Year')
  assert.equal(ws['B29']?.v, '66')
  assert(!ws['A30']?.v, 'Row 30 must be blank spacer')
  assert.equal(ws['A31']?.v, 'Tier')
  assert.equal(ws['B31']?.v, 'Items')
  assert.equal(ws['A32']?.v, 'S')
  assert.equal(ws['B32']?.v, 'Starbucks')
  assert.equal(ws['A33']?.v, 'A')
  assert.equal(ws['B33']?.v, 'Inthanin')
  assert.equal(ws['A34']?.v, 'B')
  assert.equal(ws['B34']?.v, '-', 'สมชาย ไม่มีไอเทมใน B')

  // ── คอลัมน์ D, G ต้องไม่มีข้อมูล (เพราะเปลี่ยนเป็นแนวตั้งเรียงลงล่างหมดแล้ว) ──
  assert(!ws['D1']?.v, 'Column D must be empty in vertical layout')
  assert(!ws['G1']?.v, 'Column G must be empty in vertical layout')

  // ── ตรวจสอบความกว้างของคอลัมน์ A (20 wch) และ B (85 wch) ──
  assert.equal(ws['!cols']?.[0]?.wch, 20)
  assert.equal(ws['!cols']?.[1]?.wch, 85)

  // ── ตรวจสอบ styling และ tier colors ──
  // Metadata bold
  assert.equal(ws['A2']?.s?.font?.bold, true)
  assert.equal(ws['A14']?.s?.font?.bold, true)
  assert.equal(ws['A26']?.s?.font?.bold, true)

  // User banner highlight (สีฟ้าอ่อน FFE8F0FE เพื่อให้เห็นชัดว่าใครเป็นใคร)
  assert.equal(ws['A2']?.s?.fill?.fgColor?.rgb, 'FFE8F0FE')
  assert.equal(ws['B2']?.s?.fill?.fgColor?.rgb, 'FFE8F0FE')
  assert.equal(ws['A14']?.s?.fill?.fgColor?.rgb, 'FFE8F0FE')
  assert.equal(ws['B14']?.s?.fill?.fgColor?.rgb, 'FFE8F0FE')

  // Header bold + soft gray background (FFE2E8F0)
  assert.equal(ws['A7']?.s?.font?.bold, true)
  assert.equal(ws['A7']?.s?.fill?.fgColor?.rgb, 'FFE2E8F0')
  assert.equal(ws['A19']?.s?.font?.bold, true)
  assert.equal(ws['A19']?.s?.fill?.fgColor?.rgb, 'FFE2E8F0')

  // Tier S color #ef4444
  assert.equal(ws['A8']?.s?.fill?.fgColor?.rgb, 'FFEF4444')
  assert.equal(ws['A20']?.s?.fill?.fgColor?.rgb, 'FFEF4444')
  assert.equal(ws['A32']?.s?.fill?.fgColor?.rgb, 'FFEF4444')

  // Tier A color #f97316
  assert.equal(ws['A9']?.s?.fill?.fgColor?.rgb, 'FFF97316')
  assert.equal(ws['A21']?.s?.fill?.fgColor?.rgb, 'FFF97316')
  assert.equal(ws['A33']?.s?.fill?.fgColor?.rgb, 'FFF97316')

  // Filename contains 'all'
  assert(filename.includes('all'), `Filename must include 'all': ${filename}`)

  console.log('✔ Test 5 passed! Filename:', filename)
}

// ─────────────────────────────────────────────────────────────
// Test 6: Participant = All + Filter คณะ -> คัดกรองเฉพาะคนที่ตรงกับตัวกรอง
// ─────────────────────────────────────────────────────────────
console.log('Running Test 6: Participant = All + Filter คณะ -> คัดกรองเฉพาะคนที่ตรงกับตัวกรอง...')
{
  const mockParticipantsMulti = [
    {
      user_id: 'user-001',
      username: 'มะเหมี่ยว',
      faculty: 'คณะเทคโนโลยีสารสนเทศและการสื่อสาร',
      major: 'สาขาวิชาวิศวกรรมซอฟต์แวร์',
      year: '67',
      ranking_items: [{ item_name: 'Cafe Amazon', tier: 'S' }],
    },
    {
      user_id: 'user-002',
      username: 'สมชาย',
      faculty: 'คณะวิศวกรรมศาสตร์',
      major: 'สาขาวิชาวิศวกรรมคอมพิวเตอร์',
      year: '66',
      ranking_items: [{ item_name: 'Starbucks', tier: 'S' }],
    },
  ]

  const { ws, filename } = buildCommunityExcelWorkbook(XLSX, {
    template: mockTemplate,
    participantFilter: 'all',
    facultyFilter: 'คณะวิศวกรรมศาสตร์',
    majorFilter: '',
    yearFilter: '',
    displayTiers: mockDisplayTiers,
    filteredRankings: mockParticipantsMulti,
  })

  // เฉพาะสมชายเท่านั้นที่ตรงกับคณะวิศวกรรมศาสตร์ (1 บล็อกที่ A & B)
  assert.equal(ws['B2']?.v, 'สมชาย', 'Participant must be สมชาย')
  assert.equal(ws['B3']?.v, 'คณะวิศวกรรมศาสตร์')
  assert.equal(ws['B8']?.v, 'Starbucks')

  // Column D ไม่ควรมีข้อมูลของมะเหมี่ยว
  assert(!ws['D2']?.v, 'มะเหมี่ยว must not be present when filtered out')

  // Filename contains 'all' and 'ENGR'
  assert(filename.includes('all'), `Filename must include all: ${filename}`)
  assert(filename.includes('ENGR'), `Filename must include ENGR: ${filename}`)
  console.log('✔ Test 6 passed! Filename:', filename)
}

// ─────────────────────────────────────────────────────────────
// Test 7: Participant = All + selectedTiers filter -> แสดงเฉพาะเทียร์ที่เลือก
// ─────────────────────────────────────────────────────────────
console.log('Running Test 7: Participant = All + selectedTiers filter -> แสดงเฉพาะเทียร์ที่เลือก...')
{
  const mockParticipantsMulti = [
    {
      user_id: 'user-001',
      username: 'มะเหมี่ยว',
      ranking_items: [
        { item_name: 'Cafe Amazon', tier: 'S' },
        { item_name: 'All Cafe', tier: 'A' },
      ],
    },
    {
      user_id: 'user-002',
      username: 'สมชาย',
      ranking_items: [
        { item_name: 'Starbucks', tier: 'S' },
        { item_name: 'Inthanin', tier: 'A' },
      ],
    },
  ]

  // เลือกแสดงเฉพาะ Tier S
  const onlyTierS = [{ label: 'S', color: '#ef4444', items: [] }]

  const { ws } = buildCommunityExcelWorkbook(XLSX, {
    template: mockTemplate,
    participantFilter: 'all',
    facultyFilter: '',
    majorFilter: '',
    yearFilter: '',
    displayTiers: onlyTierS,
    filteredRankings: mockParticipantsMulti,
  })

  // Block 0 (มะเหมี่ยว): แถว 8 คือ Tier S
  assert.equal(ws['A8']?.v, 'S')
  assert.equal(ws['B8']?.v, 'Cafe Amazon')

  // Block 1 (สมชาย): แถว 18 คือ Tier S (แถว 11-17 คือหัวข้อและ spacer)
  assert.equal(ws['A18']?.v, 'S')
  assert.equal(ws['B18']?.v, 'Starbucks')

  // แถว 9 ต้องไม่มีข้อมูลเทียร์ A เพราะไม่ได้เลือก
  assert(!ws['A9']?.v, 'Tier A must not be shown when not in displayTiers')
  // Column D ต้องไม่มีข้อมูล
  assert(!ws['D8']?.v, 'Column D must be empty in vertical layout')

  console.log('✔ Test 7 passed!')
}

console.log('All Community Participants Excel export tests passed successfully!')
