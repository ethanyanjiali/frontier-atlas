// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "AtlasReaderCore", platforms: [.macOS(.v13), .iOS(.v16)], products: [.library(name: "AtlasReaderCore", targets: ["AtlasReaderCore"])], targets: [.target(name: "AtlasReaderCore"), .testTarget(name: "AtlasReaderCoreTests", dependencies: ["AtlasReaderCore"])])
