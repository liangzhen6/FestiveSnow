// 生成应用图标与托盘图标（纯 CoreGraphics，无需第三方依赖）
// 用法: swift scripts/gen-icons.swift

import AppKit
import CoreGraphics

let root = FileManager.default.currentDirectoryPath
let tau = Double.pi * 2

func makeBitmap(_ size: Int, _ draw: (CGContext, CGFloat) -> Void) -> NSBitmapImageRep {
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
    )!
    let nsctx = NSGraphicsContext(bitmapImageRep: rep)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = nsctx
    let cg = nsctx.cgContext
    cg.clear(CGRect(x: 0, y: 0, width: size, height: size))
    cg.setAllowsAntialiasing(true)
    cg.setShouldAntialias(true)
    draw(cg, CGFloat(size))
    NSGraphicsContext.restoreGraphicsState()
    return rep
}

func savePNG(_ rep: NSBitmapImageRep, _ path: String) {
    let data = rep.representation(using: .png, properties: [:])!
    let url = URL(fileURLWithPath: path)
    try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    try! data.write(to: url)
    print("wrote \(path) (\(rep.pixelsWide)x\(rep.pixelsHigh))")
}

func color(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
    CGColor(
        srgbRed: CGFloat((hex >> 16) & 0xff) / 255,
        green: CGFloat((hex >> 8) & 0xff) / 255,
        blue: CGFloat(hex & 0xff) / 255,
        alpha: a
    )
}

func linear(_ cg: CGContext, from: CGPoint, to: CGPoint, _ stops: [(UInt32, CGFloat, CGFloat)]) {
    let cs = stops.map { color($0.0, $0.2) } as CFArray
    let locs = stops.map { $0.1 }
    let grad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: cs, locations: locs)!
    cg.drawLinearGradient(grad, start: from, end: to, options: [])
}

func radial(_ cg: CGContext, center: CGPoint, radius: CGFloat, _ stops: [(UInt32, CGFloat, CGFloat)], into rect: CGRect? = nil) {
    let cs = stops.map { color($0.0, $0.2) } as CFArray
    let locs = stops.map { $0.1 }
    let grad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: cs, locations: locs)!
    cg.saveGState()
    if let r = rect { cg.clip(to: r) }
    cg.drawRadialGradient(grad, startCenter: center, startRadius: 0, endCenter: center, endRadius: radius, options: [])
    cg.restoreGState()
}

func drawSnowflake(_ cg: CGContext, center: CGPoint, radius: CGFloat, lineWidth: CGFloat, col: CGColor, glow: Bool) {
    cg.saveGState()
    cg.setStrokeColor(col)
    cg.setLineWidth(lineWidth)
    cg.setLineCap(.round)
    cg.setLineJoin(.round)
    if glow {
        cg.setShadow(offset: .zero, blur: radius * 0.09, color: color(0xBBD8FF, 0.55))
    }
    let path = CGMutablePath()
    for i in 0..<6 {
        let angle = Double(i) / 6.0 * tau + Double.pi / 2
        let dx = CGFloat(cos(angle))
        let dy = CGFloat(sin(angle))
        let tip = CGPoint(x: center.x + dx * radius, y: center.y + dy * radius)
        path.move(to: center)
        path.addLine(to: tip)
        // 两侧枝杈
        for (at, len, spread) in [(0.55, 0.24, 0.62), (0.8, 0.16, 0.72)] {
            let bx = center.x + dx * radius * CGFloat(at)
            let by = center.y + dy * radius * CGFloat(at)
            for s in [-1.0, 1.0] {
                let ba = angle + s * spread
                let ex = bx + CGFloat(cos(ba)) * radius * CGFloat(len)
                let ey = by + CGFloat(sin(ba)) * radius * CGFloat(len)
                path.move(to: CGPoint(x: bx, y: by))
                path.addLine(to: CGPoint(x: ex, y: ey))
            }
        }
    }
    cg.addPath(path)
    cg.strokePath()
    // 中心小圆
    cg.setShadow(offset: .zero, blur: 0, color: nil)
    cg.setFillColor(col)
    cg.fillEllipse(in: CGRect(x: center.x - radius * 0.055, y: center.y - radius * 0.055,
                              width: radius * 0.11, height: radius * 0.11))
    cg.restoreGState()
}

func drawLantern(_ cg: CGContext, cx: CGFloat, top: CGFloat, width: CGFloat, height: CGFloat, simple: Bool = false) {
    let bodyCY = top - height / 2
    let bodyW = width
    let bodyH = height * 0.78

    // 暖光
    radial(cg, center: CGPoint(x: cx, y: bodyCY), radius: width * 1.9, [
        (0xFF6A3C, 0.0, 0.30), (0xFF6A3C, 0.5, 0.08), (0xFF6A3C, 1.0, 0.0),
    ])

    // 吊绳
    cg.setStrokeColor(color(0x8A1A18, 0.8))
    cg.setLineWidth(max(1, width * 0.03))
    cg.move(to: CGPoint(x: cx, y: top + height * 0.5))
    cg.addLine(to: CGPoint(x: cx, y: top + 3))
    cg.strokePath()

    // 顶盖
    let capW = width * 0.36
    let capH = height * 0.05
    cg.setFillColor(color(0xE8B94F))
    cg.fill(CGRect(x: cx - capW / 2, y: top - capH / 2, width: capW, height: capH))

    // 灯身
    let bodyRect = CGRect(x: cx - bodyW / 2, y: bodyCY - bodyH / 2, width: bodyW, height: bodyH)
    let bodyGrad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: [
        color(0xFF7F66), color(0xE02A24), color(0x8D0D12),
    ] as CFArray, locations: [0, 0.5, 1])!
    cg.saveGState()
    cg.addEllipse(in: bodyRect)
    cg.clip()
    cg.drawLinearGradient(bodyGrad,
                          start: CGPoint(x: 0, y: bodyRect.maxY),
                          end: CGPoint(x: 0, y: bodyRect.minY), options: [])
    cg.restoreGState()

    // 灯骨
    if !simple {
        cg.setStrokeColor(color(0x7A0C10, 0.35))
        cg.setLineWidth(max(1, width * 0.012))
        for k in [-0.33, 0.0, 0.33] {
            let x = cx + width * CGFloat(k)
            cg.move(to: CGPoint(x: x, y: bodyCY + bodyH * 0.46))
            cg.addCurve(to: CGPoint(x: x, y: bodyCY - bodyH * 0.46),
                        control1: CGPoint(x: cx + width * CGFloat(k) * 1.55, y: bodyCY + bodyH * 0.18),
                        control2: CGPoint(x: cx + width * CGFloat(k) * 1.55, y: bodyCY - bodyH * 0.18))
            cg.strokePath()
        }
        // 高光
        cg.setFillColor(color(0xFFD6AA, 0.18))
        cg.fillEllipse(in: CGRect(x: cx - width * 0.3, y: bodyCY - bodyH * 0.08,
                                  width: width * 0.26, height: bodyH * 0.5))
    }

    // 底盖
    cg.setFillColor(color(0xE8B94F))
    cg.fill(CGRect(x: cx - capW / 2, y: bodyCY - bodyH / 2 - capH * 0.7, width: capW, height: capH))

    if !simple {
        // 流苏
        cg.setStrokeColor(color(0xD9A441))
        cg.setLineWidth(max(1, width * 0.02))
        cg.move(to: CGPoint(x: cx, y: bodyCY - bodyH / 2 - capH))
        cg.addLine(to: CGPoint(x: cx, y: bodyCY - bodyH / 2 - height * 0.34))
        cg.strokePath()

        cg.setStrokeColor(color(0xD92C2A))
        cg.setLineWidth(max(1, width * 0.055))
        for dx in [-0.06, 0.0, 0.06] {
            let startY = bodyCY - bodyH / 2 - height * 0.24
            cg.move(to: CGPoint(x: cx + width * CGFloat(dx) * 0.4, y: startY))
            cg.addCurve(to: CGPoint(x: cx + width * CGFloat(dx) * 1.7, y: startY - height * 0.2),
                        control1: CGPoint(x: cx + width * CGFloat(dx), y: startY - height * 0.1),
                        control2: CGPoint(x: cx + width * CGFloat(dx) * 1.5, y: startY - height * 0.14))
            cg.strokePath()
        }
    }
}

// ===== 应用图标 1024 =====
let appRep = makeBitmap(1024) { cg, S in
    let rect = CGRect(x: 0, y: 0, width: S, height: S)
    // 圆角方底
    let inset: CGFloat = S * 0.035
    let bgRect = rect.insetBy(dx: inset, dy: inset)
    let corner = S * 0.2
    let bgPath = CGPath(roundedRect: bgRect, cornerWidth: corner, cornerHeight: corner, transform: nil)
    cg.saveGState()
    cg.addPath(bgPath)
    cg.clip()
    linear(cg, from: CGPoint(x: 0, y: S), to: CGPoint(x: 0, y: 0), [
        (0x0B1428, 0.0, 1.0), (0x16294A, 0.55, 1.0), (0x0C1830, 1.0, 1.0),
    ])
    cg.fill(rect)
    // 极光
    radial(cg, center: CGPoint(x: S * 0.28, y: S * 0.78), radius: S * 0.62, [
        (0x3E6FA8, 0.0, 0.28), (0x3E6FA8, 0.55, 0.06), (0x3E6FA8, 1.0, 0.0),
    ])
    radial(cg, center: CGPoint(x: S * 0.82, y: S * 0.24), radius: S * 0.5, [
        (0xE0483D, 0.0, 0.16), (0xE0483D, 1.0, 0.0),
    ])
    // 星星
    var seed: UInt32 = 20260206
    for _ in 0..<46 {
        seed = seed &* 1664525 &+ 1013904223
        let rx = CGFloat(seed % 10000) / 10000
        seed = seed &* 1664525 &+ 1013904223
        let ry = CGFloat(seed % 10000) / 10000
        let px = bgRect.minX + rx * bgRect.width
        let py = bgRect.minY + ry * bgRect.height
        let r = CGFloat(1 + (seed % 5)) * S * 0.0012
        cg.setFillColor(color(0xFFFFFF, 0.25 + CGFloat(seed % 50) / 140))
        cg.fillEllipse(in: CGRect(x: px - r, y: py - r, width: r * 2, height: r * 2))
    }

    // 主雪花
    drawSnowflake(cg, center: CGPoint(x: S * 0.44, y: S * 0.52), radius: S * 0.27,
                  lineWidth: S * 0.016, col: color(0xF7FBFF, 0.96), glow: true)
    // 小雪花点缀
    drawSnowflake(cg, center: CGPoint(x: S * 0.2, y: S * 0.7), radius: S * 0.06,
                  lineWidth: S * 0.006, col: color(0xDCEBFF, 0.75), glow: false)
    drawSnowflake(cg, center: CGPoint(x: S * 0.64, y: S * 0.72), radius: S * 0.04,
                  lineWidth: S * 0.005, col: color(0xDCEBFF, 0.6), glow: false)

    // 灯笼
    drawLantern(cg, cx: S * 0.74, top: S * 0.86, width: S * 0.17, height: S * 0.27)

    // 底部雪坡
    let snow = CGMutablePath()
    snow.move(to: CGPoint(x: bgRect.minX, y: bgRect.minY))
    snow.addLine(to: CGPoint(x: bgRect.minX, y: bgRect.minY + S * 0.115))
    snow.addCurve(to: CGPoint(x: bgRect.maxX, y: bgRect.minY + S * 0.1),
                  control1: CGPoint(x: S * 0.34, y: bgRect.minY + S * 0.16),
                  control2: CGPoint(x: S * 0.66, y: bgRect.minY + S * 0.06))
    snow.addLine(to: CGPoint(x: bgRect.maxX, y: bgRect.minY))
    snow.closeSubpath()
    cg.addPath(snow)
    cg.setFillColor(color(0xEDF5FF, 0.95))
    cg.fillPath()
    cg.addPath(snow)
    cg.setStrokeColor(color(0xAFC8E2, 0.6))
    cg.setLineWidth(S * 0.003)
    cg.strokePath()

    // 金色雪星
    cg.setFillColor(color(0xF2CF7E, 0.9))
    for (x, y, r) in [(0.17, 0.14, 0.006), (0.31, 0.2, 0.004), (0.55, 0.16, 0.005)] {
        cg.fillEllipse(in: CGRect(x: S * CGFloat(x) - S * CGFloat(r), y: S * CGFloat(y) - S * CGFloat(r),
                                  width: S * CGFloat(r) * 2, height: S * CGFloat(r) * 2))
    }

    cg.restoreGState()

    // 细描边
    cg.addPath(bgPath)
    cg.setStrokeColor(color(0xFFFFFF, 0.12))
    cg.setLineWidth(S * 0.003)
    cg.strokePath()
}
savePNG(appRep, "\(root)/build/icon.png")

// ===== 托盘：macOS 模板雪花 =====
for (size, name) in [(22, "trayTemplate.png"), (44, "trayTemplate@2x.png")] {
    let rep = makeBitmap(size) { cg, S in
        drawSnowflake(cg, center: CGPoint(x: S / 2, y: S / 2), radius: S * 0.44,
                      lineWidth: max(1.1, S * 0.07), col: color(0x000000, 1), glow: false)
    }
    savePNG(rep, "\(root)/src-tauri/icons/\(name)")
}

// ===== 托盘：Windows / Linux 彩色灯笼 =====
for (size, name) in [(32, "tray.png"), (64, "tray@2x.png")] {
    let rep = makeBitmap(size) { cg, S in
        drawLantern(cg, cx: S / 2, top: S * 0.94, width: S * 0.62, height: S * 0.82, simple: false)
    }
    savePNG(rep, "\(root)/src-tauri/icons/\(name)")
}

print("done")
