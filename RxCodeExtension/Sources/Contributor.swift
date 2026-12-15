import ExtensionFoundation
import RxCodeExtensionSDK

@main struct MotionSwiftContributor: AppExtension {
    var configuration: some AppExtensionConfiguration {
        ExtensionService.configuration(scenes: [], test: { _ in "MotionSwift render" })
    }
}
