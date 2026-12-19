(() => {
    const root = document.querySelector('[data-travel-gallery]');
    if (!root || root.dataset.initialized === 'true') return;
    root.dataset.initialized = 'true';

    const formatDate = value => new Date(`${value}T12:00:00`).toLocaleDateString('en-US', {
        year: 'numeric', month: 'short', day: 'numeric'
    });

    const dateRange = item => item.startDate === item.endDate
        ? formatDate(item.startDate)
        : `${formatDate(item.startDate)} – ${formatDate(item.endDate)}`;

    let lightboxPhotos = [];
    let lightboxIndex = 0;
    const lightbox = document.createElement('div');
    lightbox.className = 'travel-lightbox';
    lightbox.hidden = true;
    lightbox.innerHTML = `
        <button type="button" class="travel-lightbox-close" aria-label="Close">×</button>
        <button type="button" class="travel-lightbox-nav travel-lightbox-prev" aria-label="Previous photograph">‹</button>
        <figure><img alt=""><figcaption></figcaption></figure>
        <button type="button" class="travel-lightbox-nav travel-lightbox-next" aria-label="Next photograph">›</button>`;
    document.body.append(lightbox);

    const showLightbox = index => {
        if (!lightboxPhotos.length) return;
        lightboxIndex = (index + lightboxPhotos.length) % lightboxPhotos.length;
        const photo = lightboxPhotos[lightboxIndex];
        const image = lightbox.querySelector('img');
        image.src = photo.src;
        image.alt = photo.alt;
        lightbox.querySelector('figcaption').textContent = photo.caption;
        lightbox.hidden = false;
        document.body.classList.add('travel-lightbox-open');
    };
    const closeLightbox = () => {
        lightbox.hidden = true;
        document.body.classList.remove('travel-lightbox-open');
    };
    lightbox.querySelector('.travel-lightbox-close').addEventListener('click', closeLightbox);
    lightbox.querySelector('.travel-lightbox-prev').addEventListener('click', () => showLightbox(lightboxIndex - 1));
    lightbox.querySelector('.travel-lightbox-next').addEventListener('click', () => showLightbox(lightboxIndex + 1));
    lightbox.addEventListener('click', event => { if (event.target === lightbox) closeLightbox(); });
    document.addEventListener('keydown', event => {
        if (lightbox.hidden) return;
        if (event.key === 'Escape') closeLightbox();
        if (event.key === 'ArrowLeft') showLightbox(lightboxIndex - 1);
        if (event.key === 'ArrowRight') showLightbox(lightboxIndex + 1);
    });

    fetch('./static/data/travel.json')
        .then(response => {
            if (!response.ok) throw new Error(`Travel data request failed: ${response.status}`);
            return response.json();
        })
        .then(data => {
            root.replaceChildren();
            lightboxPhotos = [];
            data.cities.forEach(city => {
                const section = document.createElement('section');
                section.className = 'travel-event';
                const header = document.createElement('header');
                header.className = 'travel-event-header';
                header.innerHTML = `<h2>${city.city}, ${city.region}</h2><time>${dateRange(city)}</time>`;
                section.append(header);
                city.albums.forEach(album => {
                    const albumHeader = document.createElement('div');
                    albumHeader.className = 'travel-album-header';
                    const albumTitle = document.createElement('div');
                    albumTitle.className = 'travel-album-title';
                    const heading = document.createElement('h3');
                    heading.textContent = album.title;
                    albumTitle.append(heading);
                    if (album.map) {
                        const map = document.createElement('a');
                        map.className = 'travel-album-map';
                        map.textContent = 'Map';
                        map.href = album.map;
                        map.target = '_blank';
                        map.rel = 'noopener';
                        albumTitle.append(map);
                    }
                    const albumDate = document.createElement('time');
                    albumDate.textContent = dateRange(album);
                    albumHeader.append(albumTitle, albumDate);
                    const grid = document.createElement('div');
                    grid.className = 'travel-photo-grid';
                    album.photos.forEach((photo, index) => {
                    const tile = document.createElement('button');
                    tile.type = 'button';
                    tile.className = 'travel-photo';
                    tile.style.aspectRatio = `${photo.width} / ${photo.height}`;
                    const image = document.createElement('img');
                    image.src = photo.src;
                    image.loading = lightboxPhotos.length < 3 ? 'eager' : 'lazy';
                    image.decoding = 'async';
                    image.dataset.width = photo.width;
                    image.dataset.height = photo.height;
                    image.width = photo.width;
                    image.height = photo.height;
                    image.alt = `${city.city}, ${album.title}, photograph ${index + 1}`;
                    tile.append(image);
                    const globalIndex = lightboxPhotos.length;
                    lightboxPhotos.push({
                        src: photo.src,
                        alt: image.alt,
                        caption: `${city.city}, ${city.region} · ${album.title}`
                    });
                    tile.addEventListener('click', () => showLightbox(globalIndex));
                    grid.append(tile);
                });
                    section.append(albumHeader, grid);
                });
                root.append(section);
            });
        })
        .catch(error => {
            root.innerHTML = `<p class="travel-loading">The travel journal could not be loaded.</p>`;
            console.error(error);
        });
})();
