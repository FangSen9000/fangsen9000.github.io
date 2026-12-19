param(
    [string]$SelectionPath,
    [string]$OriginalsPath,
    [string]$RepositoryPath = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$workspacePath = Split-Path -Parent $RepositoryPath
if (-not $SelectionPath) { $SelectionPath = Join-Path $workspacePath 'travel-photo-picker\travel-selection.json' }
if (-not $OriginalsPath) { $OriginalsPath = Join-Path $workspacePath 'travel-photo-originals\images' }

$eventInfo = @{
    'neurips-2026-atlanta' = @{ cityId = 'atlanta'; city = 'Atlanta'; region = 'Georgia'; album = 'NeurIPS 2026' }
    'discovery-20260802' = @{ cityId = 'east-rutherford'; city = 'East Rutherford'; region = 'New Jersey'; album = 'BTS Concert - MetLife Stadium' }
    'acl-2026-san-diego' = @{ cityId = 'san-diego'; city = 'San Diego'; region = 'California'; album = 'ACL 2026' }
    'cvpr-2026-denver' = @{ cityId = 'denver'; city = 'Denver & Morrison'; region = 'Colorado'; album = 'CVPR 2026' }
    'discovery-20250720' = @{ cityId = 'san-francisco-bay-area'; city = 'San Francisco Bay Area'; region = 'California'; album = 'Stanford University' }
    'iccv-2025-honolulu' = @{ cityId = 'honolulu'; city = 'Honolulu'; region = 'Hawaii'; album = 'ICCV 2025' }
    'discovery-20250511' = @{ cityId = 'san-francisco-bay-area'; city = 'San Francisco Bay Area'; region = 'California'; album = 'San Francisco & Berkeley' }
    'discovery-20241226' = @{ cityId = 'princeton'; city = 'Princeton'; region = 'New Jersey'; album = 'Winter in Princeton' }
    'discovery-20241017' = @{ cityId = 'new-york-city'; city = 'New York City'; region = 'New York'; album = 'New York Comic Con' }
    'discovery-20241006' = @{ cityId = 'new-york-city'; city = 'New York City'; region = 'New York'; album = 'Around the City' }
    'discovery-20240918' = @{ cityId = 'new-york'; city = 'New York'; region = 'New York'; album = '(G)I-DLE Concert - UBS Arena' }
    'discovery-20240813' = @{ cityId = 'new-brunswick'; city = 'New Brunswick'; region = 'New Jersey'; album = 'Along the Raritan River' }
    'discovery-20240730' = @{ cityId = 'cinema-2024'; city = 'Cinema'; region = 'Summer 2024'; album = 'Deadpool & Wolverine' }
    'discovery-20240629' = @{ cityId = 'cinema-2024'; city = 'Cinema'; region = 'Summer 2024'; album = 'Moments We Shared' }
}

$mapTargets = @{
    'NeurIPS 2026' = 'Georgia World Congress Center, 285 Andrew Young International Blvd NW, Atlanta, GA 30313'
    'ACL 2026' = 'Manchester Grand Hyatt San Diego, 1 Market Place, San Diego, CA 92101'
    'CVPR 2026' = 'Colorado Convention Center, 700 14th Street, Denver, CO 80202'
    'ICCV 2025' = 'Hawaii Convention Center, 1801 Kalakaua Avenue, Honolulu, HI 96815'
    'BTS Concert - MetLife Stadium' = 'MetLife Stadium, 1 MetLife Stadium Drive, East Rutherford, NJ 07073'
    'New York Comic Con' = 'Jacob K. Javits Convention Center, 429 11th Avenue, New York, NY 10001'
    '(G)I-DLE Concert - UBS Arena' = 'UBS Arena, 2400 Hempstead Turnpike, Elmont, NY 11003'
    'World of Coca-Cola' = 'World of Coca-Cola, 121 Baker Street NW, Atlanta, GA 30313'
    'Georgia Aquarium' = 'Georgia Aquarium, 225 Baker Street NW, Atlanta, GA 30313'
    'Morrison Natural History Museum' = 'Morrison Natural History Museum, 501 Colorado Highway 8, Morrison, CO 80465'
    'Red Rocks Park & Amphitheatre' = 'Red Rocks Park and Amphitheatre, 18300 West Alameda Parkway, Morrison, CO 80465'
    'Stanford University' = 'Stanford University, 450 Jane Stanford Way, Stanford, CA 94305'
}

function Get-OrientedSize([System.Drawing.Image]$image) {
    $orientation = 1
    if ($image.PropertyIdList -contains 0x0112) {
        $orientation = [BitConverter]::ToUInt16($image.GetPropertyItem(0x0112).Value, 0)
    }
    if ($orientation -in 5, 6, 7, 8) {
        return @{ width = $image.Height; height = $image.Width; orientation = $orientation }
    }
    return @{ width = $image.Width; height = $image.Height; orientation = $orientation }
}

function Apply-Orientation([System.Drawing.Image]$image, [int]$orientation) {
    switch ($orientation) {
        2 { $image.RotateFlip([System.Drawing.RotateFlipType]::RotateNoneFlipX) }
        3 { $image.RotateFlip([System.Drawing.RotateFlipType]::Rotate180FlipNone) }
        4 { $image.RotateFlip([System.Drawing.RotateFlipType]::Rotate180FlipX) }
        5 { $image.RotateFlip([System.Drawing.RotateFlipType]::Rotate90FlipX) }
        6 { $image.RotateFlip([System.Drawing.RotateFlipType]::Rotate90FlipNone) }
        7 { $image.RotateFlip([System.Drawing.RotateFlipType]::Rotate270FlipX) }
        8 { $image.RotateFlip([System.Drawing.RotateFlipType]::Rotate270FlipNone) }
    }
}

function Save-WebJpeg([string]$source, [string]$destination, [int]$maxEdge = 1400) {
    $image = [System.Drawing.Image]::FromFile($source)
    try {
        $size = Get-OrientedSize $image
        Apply-Orientation $image $size.orientation
        $scale = [Math]::Min(1.0, $maxEdge / [double][Math]::Max($image.Width, $image.Height))
        $width = [Math]::Max(1, [int][Math]::Round($image.Width * $scale))
        $height = [Math]::Max(1, [int][Math]::Round($image.Height * $scale))
        $bitmap = New-Object System.Drawing.Bitmap($width, $height)
        try {
            $bitmap.SetResolution(96, 96)
            $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
            try {
                $graphics.Clear([System.Drawing.Color]::White)
                $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
                $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
                $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
                $graphics.DrawImage($image, 0, 0, $width, $height)
            } finally {
                $graphics.Dispose()
            }
            $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
            $parameters = New-Object System.Drawing.Imaging.EncoderParameters(1)
            $parameters.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, 82L)
            $bitmap.Save($destination, $codec, $parameters)
            return @{ width = $width; height = $height }
        } finally {
            $bitmap.Dispose()
        }
    } finally {
        $image.Dispose()
    }
}

function Get-JpegSize([string]$path) {
    $image = [System.Drawing.Image]::FromFile($path)
    try { return @{ width = $image.Width; height = $image.Height } }
    finally { $image.Dispose() }
}

$selection = Get-Content -LiteralPath $SelectionPath -Raw | ConvertFrom-Json
$photosById = @{}
foreach ($photo in $selection.photos) { $photosById[$photo.id] = $photo }

$outputRoot = Join-Path $RepositoryPath 'static\travel'
New-Item -ItemType Directory -Path $outputRoot -Force | Out-Null
$albums = @()

foreach ($property in $selection.eventSelectionOrder.PSObject.Properties) {
    $eventId = $property.Name
    $ids = @($property.Value)
    if ($ids.Count -eq 0) { continue }
    $orderedPhotos = @($ids | ForEach-Object { $photosById[$_] } | Where-Object { $null -ne $_ })
    if ($orderedPhotos.Count -eq 0) { continue }

    $eventDirectory = Join-Path $outputRoot $eventId
    New-Item -ItemType Directory -Path $eventDirectory -Force | Out-Null
    $albumPhotos = [ordered]@{}
    for ($index = 0; $index -lt $orderedPhotos.Count; $index++) {
        $photo = $orderedPhotos[$index]
        $source = Join-Path $OriginalsPath $photo.name
        if (-not (Test-Path -LiteralPath $source)) { throw "Missing original: $source" }
        $fileName = ('{0:D3}-{1}.jpg' -f ($index + 1), $photo.id.Substring(0, 8))
        $destination = Join-Path $eventDirectory $fileName
        $dimensions = if (Test-Path -LiteralPath $destination) {
            Get-JpegSize $destination
        } else {
            Save-WebJpeg $source $destination
        }
        $info = $eventInfo[$eventId]
        if (-not $info) {
            $info = @{ cityId = $eventId; city = $orderedPhotos[0].location; region = ''; album = $orderedPhotos[0].eventTitle }
        }
        $albumTitle = $info.album
        if ($photo.seriesId -like '*__route__*') { $albumTitle = $photo.seriesLabel }
        if (-not $albumPhotos.Contains($albumTitle)) { $albumPhotos[$albumTitle] = @() }
        $albumPhotos[$albumTitle] += [ordered]@{
            src = "./static/travel/$eventId/$fileName"
            width = $dimensions.width
            height = $dimensions.height
            date = $photo.date
            map = $photo.googleMapsUrl
        }
    }

    $dates = @($orderedPhotos | ForEach-Object { [datetime]$_.date } | Sort-Object)
    $info = $eventInfo[$eventId]
    foreach ($albumProperty in $albumPhotos.GetEnumerator()) {
        $photos = @($albumProperty.Value)
        $albumDates = @($photos | ForEach-Object { [datetime]$_.date } | Sort-Object)
        $routeMap = @($photos | ForEach-Object { $_['map'] } | Where-Object { $_ } | Select-Object -First 1)
        $genericTitles = @('Around the City', 'Winter in Princeton', 'San Francisco & Berkeley')
        $albumMap = if ($albumProperty.Key -in $genericTitles) {
            $null
        } elseif ($info.cityId -eq 'cinema-2024') {
            if ($routeMap.Count -gt 0) { [string]$routeMap[0] } else { $null }
        } else {
            $mapTarget = if ($mapTargets.ContainsKey($albumProperty.Key)) {
                $mapTargets[$albumProperty.Key]
            } else {
                "$($albumProperty.Key), $($info.city), $($info.region)"
            }
            $query = [System.Uri]::EscapeDataString($mapTarget)
            "https://www.google.com/maps/search/?api=1&query=$query"
        }
        $albums += [ordered]@{
            id = "$eventId-$($albumProperty.Key -replace '[^a-zA-Z0-9]+','-')"
            cityId = $info.cityId
            city = $info.city
            region = $info.region
            title = $albumProperty.Key
            map = $albumMap
            startDate = $albumDates[0].ToString('yyyy-MM-dd')
            endDate = $albumDates[-1].ToString('yyyy-MM-dd')
            photos = $photos
        }
    }
}

$cityMap = [ordered]@{}
foreach ($album in $albums) {
    if (-not $cityMap.Contains($album.cityId)) {
        $cityMap[$album.cityId] = [ordered]@{
            id = $album.cityId
            city = $album.city
            region = $album.region
            startDate = $album.startDate
            endDate = $album.endDate
            albums = @()
        }
    }
    $city = $cityMap[$album.cityId]
    if ($album.startDate -lt $city.startDate) { $city.startDate = $album.startDate }
    if ($album.endDate -gt $city.endDate) { $city.endDate = $album.endDate }
    $city.albums += $album
}
$cities = @($cityMap.Values | Sort-Object { [datetime]$_.endDate } -Descending)
$manifest = [ordered]@{
    generatedAt = (Get-Date).ToUniversalTime().ToString('o')
    cities = $cities
}
$manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $RepositoryPath 'static\data\travel.json') -Encoding UTF8
Write-Output ("Built {0} cities, {1} albums, and {2} photos." -f $cities.Count, $albums.Count, (($albums | ForEach-Object { $_.photos.Count } | Measure-Object -Sum).Sum))
