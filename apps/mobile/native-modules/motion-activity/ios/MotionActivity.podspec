Pod::Spec.new do |s|
  s.name           = 'MotionActivity'
  s.version        = '0.1.0'
  s.summary        = 'Around You motion activity (CoreMotion)'
  s.author         = 'Around You'
  s.homepage       = 'https://aroundyou.example'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'CoreMotion'
  s.source_files   = '**/*.swift'
end
