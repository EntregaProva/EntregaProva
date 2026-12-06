import ExpoModulesCore
import Vision

public final class ReceiptOcrModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ReceiptOcr")

    AsyncFunction("recognizeText") { (uri: String) -> String in
      guard let file = URL(string: uri), file.isFileURL else {
        throw NSError(domain: "ReceiptOcr", code: 1, userInfo: [
          NSLocalizedDescriptionKey: "A foto do canhoto está indisponível."
        ])
      }
      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      request.automaticallyDetectsLanguage = true
      try VNImageRequestHandler(url: file).perform([request])
      return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
    }
  }
}
