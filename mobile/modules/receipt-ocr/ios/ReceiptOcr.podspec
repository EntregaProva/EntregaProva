Pod::Spec.new do |s|
  s.name = 'ReceiptOcr'
  s.version = '1.0.0'
  s.summary = 'Leitura local de canhotos no EntregaProva'
  s.homepage = 'https://github.com/EntregaProva/EntregaProva'
  s.license = { :type => 'Proprietary' }
  s.author = 'EntregaProva'
  s.platform = :ios, '16.4'
  s.source = { :git => 'https://github.com/EntregaProva/EntregaProva.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,mm,swift}'
  s.frameworks = 'Vision'
end
