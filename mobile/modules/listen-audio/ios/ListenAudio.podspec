# The Listen player for iPhone: AVQueuePlayer, the lock screen's Now Playing
# and its remote commands (ListenAudioModule.swift). Set up as SDK 57's own
# modules are (ExpoAudio.podspec, ExpoImage.podspec): iOS 16.4 and up.
Pod::Spec.new do |s|
  s.name           = 'ListenAudio'
  s.version        = '1.0.0'
  s.summary        = 'PedsHub Listen: articles read aloud, in the background, with lock-screen controls'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'PedsHub'
  s.homepage       = 'https://pedshub.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,swift}"
end
