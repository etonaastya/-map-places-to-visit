// Ждём загрузки DOM, чтобы все элементы были доступны
document.addEventListener('DOMContentLoaded', function () {

    // Стили OpenFreeMap
    const STYLES = {
        dark: 'https://tiles.openfreemap.org/styles/dark',
        light: 'https://tiles.openfreemap.org/styles/bright'
    };

    const MOSCOW = [37.6173, 55.7558];

    let isDarkTheme = false;

    // Инициализация карты
    const map = new maplibregl.Map({
        container: 'map',
        style: STYLES.light,
        center: MOSCOW,
        zoom: 10
    });

    // ВАЖНО: maplibregl, а не maplibre
    map.addControl(new maplibregl.NavigationControl(), 'bottom-right');
    map.addControl(new maplibregl.FullscreenControl(), 'bottom-right');

    // Состояние
    let places = [];
    let markerInstances = [];
    let selectedCoords = null;
    let currentView = 'all';
    let editingIndex = -1;
    let currentImageData = null;
    let searchMarker = null;

    // Создание маркера поиска (красный)
    function createSearchMarkerElement() {
        const el = document.createElement('div');
        el.className = 'search-marker';
        return el;
    }

    // Установка маркера поиска на карте
    function setSearchMarker(lat, lng) {
        if (searchMarker) {
            searchMarker.remove();
        }

        const el = createSearchMarkerElement();
        searchMarker = new maplibregl.Marker({ element: el })
            .setLngLat([lng, lat])
            .setPopup(new maplibregl.Popup({ offset: 18, closeButton: true })
                .setHTML('<div class="popup-name">Найденное место</div><div class="popup-notes">Кликните "Сохранить", чтобы добавить в список</div>'))
            .addTo(map);

        searchMarker.togglePopup();
    }

    function removeSearchMarker() {
        if (searchMarker) {
            searchMarker.remove();
            searchMarker = null;
        }
    }

    // Хранилище
    function loadPlaces() {
        const saved = localStorage.getItem('places_v5');
        return saved ? JSON.parse(saved) : [];
    }

    function savePlaces() {
        localStorage.setItem('places_v5', JSON.stringify(places));
    }

    // Уведомления
    function showNotification(message, type = 'success') {
        const el = document.getElementById('notification');
        el.textContent = message;
        el.className = `notification ${type} show`;
        clearTimeout(el._timer);
        el._timer = setTimeout(() => el.classList.remove('show'), 3000);
    }

    function getCategoryLabel(cat) {
        const labels = {
            'planned': 'Запланировано',
            'added': 'Добавлено',
            'visited': 'Посещено'
        };
        return labels[cat] || cat;
    }

    function createMarkerElement(category) {
        const el = document.createElement('div');
        el.className = `place-marker ${category}`;
        return el;
    }

    function renderMarkers() {
        markerInstances.forEach(m => m.remove());
        markerInstances = [];

        places.forEach((place, index) => {
            const el = createMarkerElement(place.category);

            let popupContent = `
                <div class="popup-name">${escapeHtml(place.name)}</div>
                <div class="popup-category">${getCategoryLabel(place.category)}</div>
            `;

            if (place.image) {
                popupContent += `<img src="${place.image}" class="popup-image" alt="${escapeHtml(place.name)}">`;
            }

            if (place.notes) {
                popupContent += `<div class="popup-notes">${escapeHtml(place.notes)}</div>`;
            }

            const marker = new maplibregl.Marker({ element: el })
                .setLngLat([place.lng, place.lat])
                .setPopup(new maplibregl.Popup({ offset: 18, closeButton: false })
                    .setHTML(popupContent))
                .addTo(map);

            el.addEventListener('click', (e) => {
                e.stopPropagation();
                showPlaceDetail(index);
            });

            markerInstances.push(marker);
        });
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function renderPlacesList() {
        const container = document.getElementById('placesList');
        const filtered = getFilteredPlaces();

        document.getElementById('listCount').textContent = filtered.length;

        if (filtered.length === 0) {
            container.innerHTML = `
                <div class="empty-list">
                    <p>Список пуст</p>
                    <p>Добавьте первое место</p>
                </div>
            `;
            return;
        }

        container.innerHTML = filtered.map(({ place, index }) => `
            <div class="place-card" data-index="${index}">
                <div class="place-card-category">${getCategoryLabel(place.category)}</div>
                <div class="place-card-name">${escapeHtml(place.name)}</div>
                <div class="place-card-coords">${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}</div>
            </div>
        `).join('');

        container.querySelectorAll('.place-card').forEach(card => {
            card.addEventListener('click', () => {
                const idx = parseInt(card.dataset.index, 10);
                showPlaceDetail(idx);
            });
        });
    }

    function getFilteredPlaces() {
        return places
            .map((place, index) => ({ place, index }))
            .filter(({ place }) => currentView === 'all' || place.category === currentView);
    }

    function updateStats() {
        document.getElementById('totalPlaces').textContent = places.length;
        const visited = places.filter(p => p.category === 'visited').length;
        document.getElementById('totalVisited').textContent = visited;
    }

    function showPlaceDetail(index) {
        const place = places[index];
        if (!place) return;

        switchView('detail');

        document.getElementById('detailName').textContent = place.name;
        document.getElementById('detailCategory').textContent = getCategoryLabel(place.category);
        document.getElementById('detailCoords').textContent = `${place.lat.toFixed(6)}, ${place.lng.toFixed(6)}`;
        document.getElementById('detailNotes').textContent = place.notes || 'Нет заметок';

        const imageContainer = document.getElementById('detailImage');
        if (place.image) {
            imageContainer.innerHTML = `<img src="${place.image}" alt="${escapeHtml(place.name)}">`;
            imageContainer.classList.remove('hidden');
        } else {
            imageContainer.classList.add('hidden');
        }

        editingIndex = index;

        map.flyTo({ center: [place.lng, place.lat], zoom: 12, duration: 800 });

        if (markerInstances[index]) {
            markerInstances[index].togglePopup();
        }
    }

    function switchView(view) {
        document.getElementById('defaultView').classList.add('hidden');
        document.getElementById('formView').classList.add('hidden');
        document.getElementById('placeDetailView').classList.add('hidden');

        if (view === 'default') document.getElementById('defaultView').classList.remove('hidden');
        if (view === 'form') document.getElementById('formView').classList.remove('hidden');
        if (view === 'detail') document.getElementById('placeDetailView').classList.remove('hidden');
    }

    function enterAddMode() {
        selectedCoords = null;
        editingIndex = -1;
        currentImageData = null;
        removeSearchMarker();
        switchView('form');

        document.getElementById('placeName').value = '';
        document.getElementById('placeNotes').value = '';
        document.getElementById('placeCategory').value = 'planned';
        document.getElementById('placeImage').value = '';
        document.getElementById('placeAddress').value = '';
        document.getElementById('coordsDisplay').textContent = 'Кликните по карте или найдите адрес';
        document.getElementById('imagePreview').classList.add('hidden');
        document.getElementById('imagePreview').innerHTML = '';

        showNotification('Найдите адрес через поиск или кликните по карте', 'success');
        setTimeout(() => document.getElementById('placeName').focus(), 300);
    }

    // Обработка загрузки изображения
    document.getElementById('placeImage').addEventListener('change', function (e) {
        const file = e.target.files[0];
        if (!file) return;

        if (file.size > 2 * 1024 * 1024) {
            showNotification('Файл слишком большой. Максимум 2MB', 'error');
            return;
        }

        const reader = new FileReader();
        reader.onload = function (event) {
            currentImageData = event.target.result;
            const preview = document.getElementById('imagePreview');
            preview.innerHTML = `<img src="${currentImageData}" alt="Preview">`;
            preview.classList.remove('hidden');
        };
        reader.readAsDataURL(file);
    });

    // Поиск адреса через Nominatim
    document.getElementById('searchAddressBtn').addEventListener('click', async function () {
        const address = document.getElementById('placeAddress').value.trim();
        if (!address) {
            showNotification('Введите адрес', 'error');
            return;
        }

        // Проверяем, не координаты ли это
        const coordsMatch = address.match(/^(-?\d+\.?\d*),\s*(-?\d+\.?\d*)$/);
        if (coordsMatch) {
            const lat = parseFloat(coordsMatch[1]);
            const lng = parseFloat(coordsMatch[2]);
            selectedCoords = [lat, lng];
            document.getElementById('coordsDisplay').textContent = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
            map.flyTo({ center: [lng, lat], zoom: 14, duration: 800 });
            setSearchMarker(lat, lng);
            showNotification('Координаты установлены', 'success');
            return;
        }

        try {
            const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`);
            const data = await response.json();

            if (data.length > 0) {
                const lat = parseFloat(data[0].lat);
                const lng = parseFloat(data[0].lon);
                selectedCoords = [lat, lng];
                document.getElementById('coordsDisplay').textContent = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
                document.getElementById('placeAddress').value = data[0].display_name;
                map.flyTo({ center: [lng, lat], zoom: 14, duration: 800 });
                setSearchMarker(lat, lng);
                showNotification('Адрес найден', 'success');
            } else {
                showNotification('Адрес не найден', 'error');
            }
        } catch (error) {
            showNotification('Ошибка поиска', 'error');
        }
    });

    function savePlace() {
        const name = document.getElementById('placeName').value.trim();
        const notes = document.getElementById('placeNotes').value.trim();
        const category = document.getElementById('placeCategory').value;

        if (!name) {
            showNotification('Введите название места', 'error');
            return;
        }
        if (!selectedCoords) {
            showNotification('Сначала выберите точку на карте', 'error');
            return;
        }

        const placeData = {
            name,
            notes,
            category,
            lat: selectedCoords[0],
            lng: selectedCoords[1],
            image: currentImageData,
            createdAt: new Date().toISOString()
        };

        if (editingIndex >= 0) {
            places[editingIndex] = placeData;
            showNotification('Место обновлено', 'success');
        } else {
            places.push(placeData);
            showNotification('Место добавлено', 'success');
        }

        savePlaces();
        renderMarkers();
        renderPlacesList();
        updateStats();
        switchView('default');
        removeSearchMarker();
        selectedCoords = null;
        editingIndex = -1;
        currentImageData = null;
    }

    map.on('click', (e) => {
        const formVisible = !document.getElementById('formView').classList.contains('hidden');
        if (!formVisible) return;

        const lng = e.lngLat.lng;
        const lat = e.lngLat.lat;
        selectedCoords = [lat, lng];

        document.getElementById('coordsDisplay').textContent = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
        setSearchMarker(lat, lng);
    });

    document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', function (e) {
            e.preventDefault();
            document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
            this.classList.add('active');
            currentView = this.dataset.view;
            renderPlacesList();
        });
    });

    document.getElementById('themeToggle').addEventListener('click', function () {
        isDarkTheme = !isDarkTheme;
        document.body.classList.toggle('light-theme');
        map.setStyle(isDarkTheme ? STYLES.dark : STYLES.light);

        map.once('styledata', () => {
            renderMarkers();
        });
    });

    document.getElementById('addModeBtn').addEventListener('click', enterAddMode);
    document.getElementById('savePlaceBtn').addEventListener('click', savePlace);
    document.getElementById('cancelBtn').addEventListener('click', () => {
        switchView('default');
        removeSearchMarker();
        selectedCoords = null;
        editingIndex = -1;
        currentImageData = null;
    });
    document.getElementById('backBtn').addEventListener('click', () => {
        switchView('default');
        removeSearchMarker();
        editingIndex = -1;
    });

    document.getElementById('editBtn').addEventListener('click', function () {
        const place = places[editingIndex];
        if (!place) return;

        switchView('form');
        document.getElementById('placeName').value = place.name;
        document.getElementById('placeNotes').value = place.notes || '';
        document.getElementById('placeCategory').value = place.category;
        selectedCoords = [place.lat, place.lng];
        document.getElementById('coordsDisplay').textContent = `${place.lat.toFixed(6)}, ${place.lng.toFixed(6)}`;
        setSearchMarker(place.lat, place.lng);

        if (place.image) {
            currentImageData = place.image;
            const preview = document.getElementById('imagePreview');
            preview.innerHTML = `<img src="${place.image}" alt="Preview">`;
            preview.classList.remove('hidden');
        }
    });

    document.getElementById('deleteBtn').addEventListener('click', function () {
        if (editingIndex < 0) return;
        if (!confirm('Удалить это место?')) return;

        places.splice(editingIndex, 1);
        savePlaces();
        renderMarkers();
        renderPlacesList();
        updateStats();
        switchView('default');
        removeSearchMarker();
        editingIndex = -1;
        showNotification('Место удалено', 'success');
    });

    // Инициализация после загрузки карты
    map.on('load', () => {
        places = loadPlaces();
        renderMarkers();
        renderPlacesList();
        updateStats();
    });

});