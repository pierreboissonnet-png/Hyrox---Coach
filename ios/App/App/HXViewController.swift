// Contrôleur principal : enregistre les modules natifs propres à Hyrox Coach.
import UIKit
import Capacitor

class HXViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(HealthSyncPlugin())
        bridge?.registerPluginInstance(HXLivePlugin())
        bridge?.registerPluginInstance(AppleAIPlugin())
        bridge?.registerPluginInstance(HXAlarmPlugin())
    }
}
