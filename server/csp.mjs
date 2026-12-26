// The local document policy follows the resources used by the app and GIS.
// The inline hashes cover the GIS styles observed in Firefox and Chrome on the
// local gate; revisit them when GIS changes. Browser tests observe this header.
export const documentCsp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src-elem 'self' https://accounts.google.com/gsi/style 'sha256-XK7RzFyLTTNIa7i/q0MboN4v9nTZbxnn4RyrujogKrg=' 'sha256-88QphsXJQwxKP9xXR175ZSMzpaq6Swzj9u3QQ+G2Wig='",
  "style-src-attr 'unsafe-hashes' 'sha256-T6AAKdWxO6p6GZVyzGAJDSLhOoPuuoZ6LlqMX153CvM=' 'sha256-2EA12+9d+s6rrc0rkdIjfmjbh6p2o0ZSXs4wbZuk/tA=' 'sha256-mh6g+YvXitWjQBOga+nNJ4fqJC2sJI2lufnzl3By/GY=' 'sha256-lNwrcmxZK+GWWpofi2iadUrafXq9iXdg2vKPMh1zFjM=' 'sha256-/NAzIV0UZjora6la1jgdDN9mQ1erpm0+Y2osWuSlG0Q=' 'sha256-qhuPdMIyitsie5l+rVqi1rLMM5kKX8GH2i6ece7IvkY=' 'sha256-Q/M9yVKJL2fvhvMAcN6A5UDjCQjqxQM5ZL9bwwofeQU=' 'sha256-otFtGIvUB/fTFyTec6ln9lAqHBPo2k+ye1cTWF8TQaA='",
  "img-src 'self' data:",
  "connect-src 'self' https://accounts.google.com/gsi/",
  'frame-src https://accounts.google.com/gsi/',
  "form-action 'self'",
].join('; ');
