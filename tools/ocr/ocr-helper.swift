// A long-running text reader built on Apple's Vision framework (macOS only).
//
// stdin : one JSON object per line   {"id": 1, "path": "/tmp/crop.jpg", "upscale": true}
// stdout: one JSON object per line   {"id": 1, "ms": 54.2, "width": 640, "text": "line 1\nline 2"}
//
// Kept alive between requests so Vision's models stay warm (about 55 ms per image instead of a cold start).
import Foundation
import Vision
import AppKit
import CoreImage

let ciContext = CIContext()

/// Small boxes read much better when enlarged and sharpened first (measured: 17% -> 3.6% errors at 380 px wide).
func prepare(_ cg: CGImage, upscale: Bool) -> CGImage {
    guard upscale, cg.width < 700 else { return cg }
    let input = CIImage(cgImage: cg)
    guard let scale = CIFilter(name: "CILanczosScaleTransform") else { return cg }
    scale.setValue(input, forKey: kCIInputImageKey)
    scale.setValue(2.0, forKey: kCIInputScaleKey)
    scale.setValue(1.0, forKey: kCIInputAspectRatioKey)
    guard var out = scale.outputImage else { return cg }
    if let sharpen = CIFilter(name: "CIUnsharpMask") {
        sharpen.setValue(out, forKey: kCIInputImageKey)
        sharpen.setValue(2.0, forKey: kCIInputRadiusKey)
        sharpen.setValue(1.2, forKey: kCIInputIntensityKey)
        if let s = sharpen.outputImage { out = s }
    }
    return ciContext.createCGImage(out, from: out.extent) ?? cg
}

func recognize(path: String, upscale: Bool) -> (text: String, width: Int)? {
    guard let img = NSImage(contentsOfFile: path),
          let cg0 = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return nil }
    let cg = prepare(cg0, upscale: upscale)
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = true
    try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([request])
    // Top to bottom (Vision's origin is bottom-left), then left to right.
    let observations = (request.results ?? []).sorted { a, b in
        if abs(a.boundingBox.midY - b.boundingBox.midY) > 0.02 { return a.boundingBox.midY > b.boundingBox.midY }
        return a.boundingBox.minX < b.boundingBox.minX
    }
    let text = observations.compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
    return (text, cg0.width)
}

func emit(_ object: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: object), let line = String(data: data, encoding: .utf8) {
        print(line)
        fflush(stdout)
    }
}

/// Vision loads its model on first use (~400 ms); do that now, on a throwaway picture, not on the first real frame.
func warmUp() {
    let size = NSSize(width: 480, height: 90)
    let image = NSImage(size: size)
    image.lockFocus()
    NSColor.white.setFill()
    NSRect(origin: .zero, size: size).fill()
    ("Warming up the reader" as NSString).draw(at: NSPoint(x: 12, y: 24), withAttributes: [.font: NSFont.systemFont(ofSize: 34), .foregroundColor: NSColor.black])
    image.unlockFocus()
    guard let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
          let png = rep.representation(using: .png, properties: [:]) else { return }
    let path = NSTemporaryDirectory() + "ocr-helper-warmup.png"
    try? png.write(to: URL(fileURLWithPath: path))
    _ = recognize(path: path, upscale: false)
    try? FileManager.default.removeItem(atPath: path)
}

warmUp()
emit(["ready": true])
while let line = readLine() {
    guard let data = line.data(using: .utf8),
          let req = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let id = req["id"], let path = req["path"] as? String else { continue }
    let started = DispatchTime.now()
    if let result = recognize(path: path, upscale: (req["upscale"] as? Bool) ?? true) {
        let ms = Double(DispatchTime.now().uptimeNanoseconds - started.uptimeNanoseconds) / 1e6
        emit(["id": id, "ms": ms, "width": result.width, "text": result.text])
    } else {
        emit(["id": id, "error": "could not read image"])
    }
}
