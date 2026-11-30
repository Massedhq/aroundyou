# iOS real-device checklist
Device: ______ iOS version: ______ Build: ______ Date: ______ Tester: ______

- [ ] Install via TestFlight/dev build; launch; splash correct; Keychain session survives relaunch
- [ ] Location "While Using" → later "Change to Always Allow" prompt appears after enabling sharing; purpose strings read correctly
- [ ] Blue location indicator shows while background sharing
- [ ] App backgrounded 30 min walking → updates arrive (iOS may defer; note cadence ____)
- [ ] Swipe-up force quit → member sees "Last known"; app does not claim live
- [ ] Significant movement after force quit → note whether iOS relaunches (expected: limited)
- [ ] Motion & Fitness permission → motion type correct (CoreMotion module)
- [ ] Local Network prompt appears only when discovering cameras
- [ ] Push: arrival, doorbell, SOS (time-sensitive) delivered; Focus mode behaviour noted
- [ ] Face ID test in Security settings
- [ ] Navigation voice through CarPlay/Bluetooth audio (not CarPlay UI); screen stays awake
- [ ] VoiceOver labels on all tabs, SOS, camera controls; Dynamic Type at XXXL
- [ ] Low Power Mode: sampling slows; app shows status honestly
- [ ] Battery drain over 8 h sharing: ____%
