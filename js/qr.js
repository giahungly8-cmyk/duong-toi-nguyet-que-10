/**
 * qr.js — Bộ sinh mã QR chuẩn ISO/IEC 18004 THUẦN JS (KHÔNG vẽ SVG ngẫu nhiên giả!)
 * - Byte mode UTF-8, ECC Level M (Versions 1..10, mã hóa tới 213 byte URL)
 * - Reed-Solomon GF(256) (đa thức 0x11D), BCH(15,5) format info, BCH(18,6) version info
 * - Đủ 8 mask patterns kèm tính penalty chuẩn ISO để chọn mask tối ưu nhất
 * - Luôn xuất nền trắng #FFFFFF + quiet zone 4 module để camera iPhone/Android quét ăn ngay
 */
(function (global) {
  "use strict";

  // Bảng GF(256) đa thức nguyên thủy x^8 + x^4 + x^3 + x^2 + 1 (0x11D)
  var GF_EXP = new Array(512);
  var GF_LOG = new Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (var j = 255; j < 512; j++) {
      GF_EXP[j] = GF_EXP[j - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var next = new Array(poly.length + 1).fill(0);
      var factor = GF_EXP[i];
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecCount) {
    var gen = rsGeneratorPoly(ecCount);
    var res = new Array(ecCount).fill(0);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ res.shift();
      res.push(0);
      if (factor !== 0) {
        for (var j = 0; j < ecCount; j++) {
          res[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return res;
  }

  // Thông số chuẩn ISO/IEC 18004 cho ECC Level M (Versions 1..10):
  // [totalDataCodewords, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, alignCenters[]]
  var VER_TABLE_M = [
    null,
    [16, 10, 1, 16, 0, 0, []],
    [28, 16, 1, 28, 0, 0, [6, 18]],
    [44, 26, 1, 44, 0, 0, [6, 22]],
    [64, 18, 2, 32, 0, 0, [6, 26]],
    [86, 24, 2, 43, 0, 0, [6, 30]],
    [108, 16, 4, 27, 0, 0, [6, 34]],
    [124, 18, 4, 31, 0, 0, [6, 22, 38]],
    [154, 22, 2, 38, 2, 39, [6, 24, 42]],
    [182, 22, 3, 36, 2, 37, [6, 26, 46]],
    [216, 26, 4, 43, 1, 44, [6, 28, 50]]
  ];

  // Remainder bits cuối stream sau interleave
  var REMAINDER_BITS = [0, 0, 7, 7, 7, 7, 7, 0, 0, 0, 0];

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(str));
    }
    var bytes = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) {
        bytes.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
      } else {
        bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
      }
    }
    return bytes;
  }

  function pickVersion(byteLen) {
    for (var v = 1; v <= 10; v++) {
      var countBits = v <= 9 ? 8 : 16;
      var capBits = VER_TABLE_M[v][0] * 8;
      if (4 + countBits + byteLen * 8 <= capBits) {
        return v;
      }
    }
    throw new Error("Nội dung QR quá dài (> 213 byte).");
  }

  function pushBits(arr, value, bitLen) {
    for (var i = bitLen - 1; i >= 0; i--) {
      arr.push((value >>> i) & 1);
    }
  }

  function buildCodewords(bytes, version) {
    var spec = VER_TABLE_M[version];
    var totalData = spec[0];
    var ecPerBlock = spec[1];
    var g1Blocks = spec[2];
    var g1Data = spec[3];
    var g2Blocks = spec[4];
    var g2Data = spec[5];

    var bits = [];
    // Mode indicator: Byte = 0100
    pushBits(bits, 0b0100, 4);
    // Character count indicator
    pushBits(bits, bytes.length, version <= 9 ? 8 : 16);
    for (var i = 0; i < bytes.length; i++) pushBits(bits, bytes[i], 8);

    // Terminator (tối đa 4 bit 0)
    var maxBits = totalData * 8;
    var term = Math.min(4, maxBits - bits.length);
    for (var t = 0; t < term; t++) bits.push(0);

    // Căn chẵn byte
    while (bits.length % 8 !== 0) bits.push(0);

    // Đổi thành mảng byte
    var dataBytes = [];
    for (var b = 0; b < bits.length; b += 8) {
      var val = 0;
      for (var k = 0; k < 8; k++) val = (val << 1) | bits[b + k];
      dataBytes.push(val);
    }

    // Pad bytes luân phiên 0xEC, 0x11
    var padToggle = 0;
    while (dataBytes.length < totalData) {
      dataBytes.push(padToggle % 2 === 0 ? 0xEC : 0x11);
      padToggle++;
    }

    // Chia blocks & tính RS EC
    var blocks = [];
    var ecBlocks = [];
    var offset = 0;
    for (var b1 = 0; b1 < g1Blocks; b1++) {
      var blk1 = dataBytes.slice(offset, offset + g1Data);
      blocks.push(blk1);
      ecBlocks.push(rsComputeRemainder(blk1, ecPerBlock));
      offset += g1Data;
    }
    for (var b2 = 0; b2 < g2Blocks; b2++) {
      var blk2 = dataBytes.slice(offset, offset + g2Data);
      blocks.push(blk2);
      ecBlocks.push(rsComputeRemainder(blk2, ecPerBlock));
      offset += g2Data;
    }

    // Xen kẽ (interleave) dữ liệu rồi tới EC
    var interleaved = [];
    var maxLen = Math.max(g1Data, g2Data);
    for (var c = 0; c < maxLen; c++) {
      for (var bi = 0; bi < blocks.length; bi++) {
        if (c < blocks[bi].length) interleaved.push(blocks[bi][c]);
      }
    }
    for (var e = 0; e < ecPerBlock; e++) {
      for (var ebi = 0; ebi < ecBlocks.length; ebi++) {
        interleaved.push(ecBlocks[ebi][e]);
      }
    }
    return interleaved;
  }

  function createMatrix(size) {
    var m = new Array(size);
    for (var r = 0; r < size; r++) m[r] = new Array(size).fill(null);
    return m;
  }

  function setMod(m, reserved, r, c, val) {
    m[r][c] = val ? 1 : 0;
    reserved[r][c] = true;
  }

  function drawFinder(m, reserved, size, top, left) {
    for (var dr = -1; dr <= 7; dr++) {
      for (var dc = -1; dc <= 7; dc++) {
        var r = top + dr;
        var c = left + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        var inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        var isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        var isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setMod(m, reserved, r, c, inOuter && (isBorder || isCenter));
      }
    }
  }

  function drawAlignment(m, reserved, cr, cc) {
    for (var dr = -2; dr <= 2; dr++) {
      for (var dc = -2; dc <= 2; dc++) {
        var dist = Math.max(Math.abs(dr), Math.abs(dc));
        setMod(m, reserved, cr + dr, cc + dc, dist === 0 || dist === 2);
      }
    }
  }

  function bchFormatBits(mask) {
    // ECC Level M = 00
    var data = (0b00 << 3) | mask;
    var rem = data << 10;
    var poly = 0x537; // x^10 + x^8 + x^5 + x^4 + x^2 + x + 1
    for (var i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function bchVersionBits(version) {
    var rem = version << 12;
    var poly = 0x1F25; // x^12 + x^11 + x^10 + x^9 + x^8 + x^5 + x^2 + 1
    for (var i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) rem ^= poly << (i - 12);
    }
    return (version << 12) | rem;
  }

  function drawFormatInfo(m, size, mask) {
    var bits = bchFormatBits(mask);
    // Bit 14 (MSB) tới Bit 0 (LSB)
    for (var i = 0; i <= 5; i++) m[8][i] = (bits >>> (14 - i)) & 1;
    m[8][7] = (bits >>> 8) & 1;
    m[8][8] = (bits >>> 7) & 1;
    m[7][8] = (bits >>> 6) & 1;
    for (var j = 0; j <= 5; j++) m[5 - j][8] = (bits >>> (5 - j)) & 1;

    // Bản sao 2
    for (var k = 0; k < 7; k++) m[size - 1 - k][8] = (bits >>> (14 - k)) & 1;
    for (var p = 0; p < 8; p++) m[8][size - 8 + p] = (bits >>> (7 - p)) & 1;
  }

  function drawVersionInfo(m, reserved, size, version) {
    if (version < 7) return;
    var bits = bchVersionBits(version);
    for (var i = 0; i < 18; i++) {
      var bit = (bits >>> i) & 1;
      var a = Math.floor(i / 3);
      var b = (size - 11) + (i % 3);
      setMod(m, reserved, a, b, bit);
      setMod(m, reserved, b, a, bit);
    }
  }

  function maskCondition(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
    return false;
  }

  function computePenalty(m, size) {
    var pen = 0;
    // Rule 1: runs of 5+ same color
    for (var r = 0; r < size; r++) {
      var run = 1;
      for (var c = 1; c < size; c++) {
        if (m[r][c] === m[r][c - 1]) run++;
        else {
          if (run >= 5) pen += 3 + (run - 5);
          run = 1;
        }
      }
      if (run >= 5) pen += 3 + (run - 5);
    }
    for (var c2 = 0; c2 < size; c2++) {
      var run2 = 1;
      for (var r2 = 1; r2 < size; r2++) {
        if (m[r2][c2] === m[r2 - 1][c2]) run2++;
        else {
          if (run2 >= 5) pen += 3 + (run2 - 5);
          run2 = 1;
        }
      }
      if (run2 >= 5) pen += 3 + (run2 - 5);
    }
    // Rule 2: 2x2 blocks
    for (var r3 = 0; r3 < size - 1; r3++) {
      for (var c3 = 0; c3 < size - 1; c3++) {
        var v = m[r3][c3];
        if (v === m[r3][c3 + 1] && v === m[r3 + 1][c3] && v === m[r3 + 1][c3 + 1]) pen += 3;
      }
    }
    // Rule 3: finder-like patterns
    var pat1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    var pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    for (var r4 = 0; r4 < size; r4++) {
      for (var c4 = 0; c4 <= size - 11; c4++) {
        var ok1 = true, ok2 = true;
        for (var k = 0; k < 11; k++) {
          if (m[r4][c4 + k] !== pat1[k]) ok1 = false;
          if (m[r4][c4 + k] !== pat2[k]) ok2 = false;
        }
        if (ok1 || ok2) pen += 40;
      }
    }
    for (var c5 = 0; c5 < size; c5++) {
      for (var r5 = 0; r5 <= size - 11; r5++) {
        var ok3 = true, ok4 = true;
        for (var k2 = 0; k2 < 11; k2++) {
          if (m[r5 + k2][c5] !== pat1[k2]) ok3 = false;
          if (m[r5 + k2][c5] !== pat2[k2]) ok4 = false;
        }
        if (ok3 || ok4) pen += 40;
      }
    }
    // Rule 4: dark ratio balance
    var dark = 0;
    for (var r6 = 0; r6 < size; r6++) {
      for (var c6 = 0; c6 < size; c6++) if (m[r6][c6]) dark++;
    }
    var pct = (dark * 100) / (size * size);
    pen += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return pen;
  }

  function encodeMatrix(text) {
    var bytes = toUtf8Bytes(String(text || ""));
    var version = pickVersion(bytes.length);
    var size = 17 + 4 * version;
    var codewords = buildCodewords(bytes, version);

    // Tạo mảng bit dữ liệu + remainder
    var allBits = [];
    for (var i = 0; i < codewords.length; i++) pushBits(allBits, codewords[i], 8);
    for (var rb = 0; rb < REMAINDER_BITS[version]; rb++) allBits.push(0);

    var base = createMatrix(size);
    var reserved = createMatrix(size);
    for (var rr = 0; rr < size; rr++) reserved[rr] = new Array(size).fill(false);

    // Finder patterns + separators
    drawFinder(base, reserved, size, 0, 0);
    drawFinder(base, reserved, size, 0, size - 7);
    drawFinder(base, reserved, size, size - 7, 0);

    // Timing patterns
    for (var t = 8; t < size - 8; t++) {
      setMod(base, reserved, 6, t, t % 2 === 0);
      setMod(base, reserved, t, 6, t % 2 === 0);
    }

    // Alignment patterns
    var centers = VER_TABLE_M[version][6];
    for (var ai = 0; ai < centers.length; ai++) {
      for (var aj = 0; aj < centers.length; aj++) {
        var ar = centers[ai], ac = centers[aj];
        if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
        drawAlignment(base, reserved, ar, ac);
      }
    }

    // Dark module
    setMod(base, reserved, size - 8, 8, true);

    // Reserve format info cells
    for (var f1 = 0; f1 < 9; f1++) {
      reserved[8][f1] = true;
      reserved[f1][8] = true;
    }
    for (var f2 = 0; f2 < 8; f2++) {
      reserved[8][size - 8 + f2] = true;
      reserved[size - 1 - f2][8] = true;
    }

    // Version info (>= V7)
    drawVersionInfo(base, reserved, size, version);

    // Đặt bit dữ liệu theo đường zigzag từ phải sang trái
    var bitIdx = 0;
    var up = true;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--; // Bỏ qua cột timing pattern
      for (var step = 0; step < size; step++) {
        var row = up ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var cc = col - dx;
          if (!reserved[row][cc]) {
            base[row][cc] = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
          }
        }
      }
      up = !up;
    }

    // Chọn mask có penalty thấp nhất
    var bestMask = 0;
    var bestPen = Infinity;
    var bestMat = null;

    for (var mask = 0; mask < 8; mask++) {
      var mat = base.map(function (rowArr) { return rowArr.slice(); });
      for (var mr = 0; mr < size; mr++) {
        for (var mc = 0; mc < size; mc++) {
          if (!reserved[mr][mc] && maskCondition(mask, mr, mc)) {
            mat[mr][mc] ^= 1;
          }
        }
      }
      drawFormatInfo(mat, size, mask);
      var pen = computePenalty(mat, size);
      if (pen < bestPen) {
        bestPen = pen;
        bestMask = mask;
        bestMat = mat;
      }
    }

    return {
      version: version,
      size: size,
      mask: bestMask,
      modules: bestMat
    };
  }

  function toSvg(text, opts) {
    var o = opts || {};
    var margin = typeof o.margin === "number" ? o.margin : 4;
    var qr = encodeMatrix(text);
    var total = qr.size + margin * 2;
    var paths = [];
    for (var r = 0; r < qr.size; r++) {
      for (var c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          paths.push("M" + (c + margin) + "," + (r + margin) + "h1v1h-1z");
        }
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total +
      '" shape-rendering="crispEdges" role="img" aria-label="Mã QR vào phòng">' +
      '<rect width="' + total + '" height="' + total + '" fill="#ffffff"/>' +
      '<path d="' + paths.join("") + '" fill="#000000"/></svg>';
  }

  function renderToCanvas(canvas, text, pxSize) {
    var qr = encodeMatrix(text);
    var margin = 4;
    var total = qr.size + margin * 2;
    var size = pxSize || 240;
    var scale = Math.max(1, Math.floor(size / total));
    var actual = total * scale;
    canvas.width = actual;
    canvas.height = actual;
    var ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, actual, actual);
    ctx.fillStyle = "#000000";
    for (var r = 0; r < qr.size; r++) {
      for (var c = 0; c < qr.size; c++) {
        if (qr.modules[r][c]) {
          ctx.fillRect((c + margin) * scale, (r + margin) * scale, scale, scale);
        }
      }
    }
    return qr;
  }

  global.QR = {
    encodeMatrix: encodeMatrix,
    toSvg: toSvg,
    renderToCanvas: renderToCanvas
  };
})(window);
