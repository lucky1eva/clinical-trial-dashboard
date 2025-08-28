// Global state
let allStudies = [];
let filteredStudies = [];
let currentCategory = 'overview';

// Initialize app
document.addEventListener('DOMContentLoaded', function() {
    initializeApp();
});

async function initializeApp() {
    showLoading(true);
    
    try {
        await loadStudies();
        initializeEventListeners();
        populateFilters();
        showOverview();
        showLoading(false);
    } catch (error) {
        console.error('Error initializing app:', error);
        showError('Failed to load clinical trials data. Please check if the JSON files are in the correct location and the manifest is generated.');
        showLoading(false);
    }
}

// Load JSON studies using manifest
async function loadStudies() {
    try {
        // First, load the manifest file
        console.log('Loading manifest...');
        const manifestResponse = await fetch('data/manifest.json');
        
        if (!manifestResponse.ok) {
            throw new Error(`Manifest not found. Please run generate_manifest.py first. Status: ${manifestResponse.status}`);
        }
        
        const manifest = await manifestResponse.json();
        console.log(`Manifest loaded: ${manifest.total_files} files found`);
        
        if (!manifest.files || manifest.files.length === 0) {
            throw new Error('No JSON files listed in manifest. Please add JSON files to data/ folder and run generate_manifest.py');
        }
        
        // Load each JSON file listed in the manifest
        const promises = manifest.files.map(async filename => {
            try {
                console.log(`Loading: ${filename}`);
                const response = await fetch(`data/${filename}`);
                
                if (!response.ok) {
                    throw new Error(`Failed to load ${filename}: ${response.status} ${response.statusText}`);
                }
                
                const data = await response.json();
                data._sourceFile = filename;
                data._loadedAt = new Date().toISOString();
                
                console.log(`✅ Loaded: ${filename}`);
                return data;
                
            } catch (error) {
                console.error(`❌ Error loading ${filename}:`, error);
                return null; // Return null for failed loads
            }
        });
        
        // Wait for all files to load
        const results = await Promise.all(promises);
        
        // Filter out failed loads
        allStudies = results.filter(study => study !== null);
        filteredStudies = [...allStudies];
        
        console.log(`📊 Successfully loaded ${allStudies.length} out of ${manifest.total_files} studies`);
        
        if (allStudies.length === 0) {
            throw new Error('No studies could be loaded. Please check your JSON files format.');
        }
        
        updateHeaderStats();
        
    } catch (error) {
        console.error('Error in loadStudies:', error);
        throw error; // Re-throw to be caught by initializeApp
    }
}

// Event listeners
function initializeEventListeners() {
    // Navigation
    document.querySelectorAll('.nav-button').forEach(button => {
        button.addEventListener('click', function() {
            const category = this.dataset.category;
            switchCategory(category);
        });
    });

    // Search and filters
    document.getElementById('searchInput').addEventListener('input', debounce(applyFilters, 300));
    document.getElementById('yearFilter').addEventListener('change', applyFilters);
    document.getElementById('designFilter').addEventListener('change', applyFilters);
    document.getElementById('conditionFilter').addEventListener('change', applyFilters);
    document.getElementById('clearFilters').addEventListener('click', clearAllFilters);

    // Modal
    document.querySelector('.close-modal').addEventListener('click', closeModal);
    document.getElementById('studyModal').addEventListener('click', function(e) {
        if (e.target === this) closeModal();
    });
    
    // Escape key to close modal
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') closeModal();
    });
}

// Populate filter dropdowns
function populateFilters() {
    const years = [...new Set(allStudies.map(s => s.study_characteristics?.publication_year).filter(Boolean))];
    const designs = [...new Set(allStudies.map(s => s.study_characteristics?.design).filter(Boolean))];
    const conditions = [...new Set(allStudies.map(s => {
        const pop = s.population;
        if (typeof pop === 'string') {
            try {
                const parsed = JSON.parse(pop);
                return parsed.condition;
            } catch {
                return null;
            }
        }
        return pop?.condition;
    }).filter(Boolean))];

    populateSelect('yearFilter', years.sort((a, b) => b - a));
    populateSelect('designFilter', designs.sort());
    populateSelect('conditionFilter', conditions.sort());
}

function populateSelect(selectId, options) {
    const select = document.getElementById(selectId);
    const currentValue = select.value;
    
    // Clear existing options except first
    while (select.children.length > 1) {
        select.removeChild(select.lastChild);
    }
    
    options.forEach(option => {
        const optionElement = document.createElement('option');
        optionElement.value = option;
        optionElement.textContent = option;
        select.appendChild(optionElement);
    });
    
    select.value = currentValue;
}

// Navigation
function switchCategory(category) {
    currentCategory = category;
    
    // Update active nav button
    document.querySelectorAll('.nav-button').forEach(btn => btn.classList.remove('active'));
    document.querySelector(`[data-category="${category}"]`).classList.add('active');
    
    // Show appropriate content
    if (category === 'overview') {
        showOverview();
    } else {
        showCategoryContent(category);
    }
}

// Show overview section
function showOverview() {
    document.getElementById('overview-section').classList.add('active');
    document.getElementById('dynamic-section').classList.remove('active');
    document.getElementById('noResults').style.display = 'none';
    
    updateOverviewStats();
    createCharts();
}

// Show category content
function showCategoryContent(category) {
    document.getElementById('overview-section').classList.remove('active');
    document.getElementById('dynamic-section').classList.add('active');
    
    updateCategoryHeader(category);
    displayStudyCards(category);
}

// Update header statistics
function updateHeaderStats() {
    const totalStudies = allStudies.length;
    const totalParticipants = calculateTotalParticipants();
    
    document.getElementById('totalStudies').textContent = totalStudies;
    document.getElementById('totalParticipants').textContent = totalParticipants.toLocaleString();
}

// Update overview statistics
function updateOverviewStats() {
    const totalStudies = filteredStudies.length;
    const totalParticipants = calculateTotalParticipants(filteredStudies);
    const years = [...new Set(filteredStudies.map(s => s.study_characteristics?.publication_year).filter(Boolean))];
    const avgSampleSize = Math.round(filteredStudies.reduce((sum, s) => sum + (s.study_characteristics?.sample_size || 0), 0) / totalStudies);
    
    document.getElementById('overviewStudies').textContent = totalStudies;
    document.getElementById('overviewParticipants').textContent = totalParticipants.toLocaleString();
    document.getElementById('overviewYears').textContent = years.length ? `${Math.min(...years)}-${Math.max(...years)}` : '-';
    document.getElementById('overviewAvgSize').textContent = avgSampleSize || 0;
}

// Calculate total participants
function calculateTotalParticipants(studies = allStudies) {
    return studies.reduce((sum, study) => {
        const sampleSize = study.study_characteristics?.sample_size || 0;
        return sum + sampleSize;
    }, 0);
}

// Create charts for overview
function createCharts() {
    createConditionsChart();
    createDesignsChart();
    createLocationsChart();
}

function createConditionsChart() {
    const conditions = {};
    
    filteredStudies.forEach(study => {
        const pop = study.population;
        let condition = 'Unknown';
        
        if (typeof pop === 'string') {
            try {
                const parsed = JSON.parse(pop);
                condition = parsed.condition || 'Unknown';
            } catch {
                condition = 'Unknown';
            }
        } else if (pop?.condition) {
            condition = pop.condition;
        }
        
        conditions[condition] = (conditions[condition] || 0) + 1;
    });
    
    createChart('conditionsChart', conditions);
}

function createDesignsChart() {
    const designs = {};
    
    filteredStudies.forEach(study => {
        const design = study.study_characteristics?.design || 'Unknown';
        designs[design] = (designs[design] || 0) + 1;
    });
    
    createChart('designsChart', designs);
}

function createLocationsChart() {
    const locations = {};
    
    filteredStudies.forEach(study => {
        const location = study.study_characteristics?.geographic_location || 'Unknown';
        locations[location] = (locations[location] || 0) + 1;
    });
    
    createChart('locationsChart', locations);
}

function createChart(containerId, data) {
    const container = document.getElementById(containerId);
    container.innerHTML = '';
    
    const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
    const maxValue = Math.max(...entries.map(([, value]) => value));
    
    if (entries.length === 0) {
        container.innerHTML = '<p style="color: #64748b; font-style: italic;">No data available</p>';
        return;
    }
    
    entries.forEach(([label, value]) => {
        const percentage = (value / maxValue) * 100;
        
        const chartItem = document.createElement('div');
        chartItem.className = 'chart-item';
        
        chartItem.innerHTML = `
            <span class="chart-label">${label}</span>
            <div class="chart-bar">
                <div class="chart-fill" style="width: ${percentage}%"></div>
            </div>
            <span class="chart-value">${value}</span>
        `;
        
        container.appendChild(chartItem);
    });
}

// Update category header
function updateCategoryHeader(category) {
    const headers = {
        study_characteristics: {
            title: 'Study Characteristics',
            description: 'Detailed information about study designs, methodologies, and publication details'
        },
        population: {
            title: 'Study Populations',
            description: 'Participant demographics, sample sizes, and inclusion criteria across studies'
        },
        intervention: {
            title: 'Interventions',
            description: 'Treatment protocols, dosages, frequencies, and intervention details'
        },
        outcomes: {
            title: 'Study Outcomes',
            description: 'Primary and secondary outcomes, measurements, and statistical results'
        }
    };
    
    const header = headers[category] || { title: 'Study Data', description: 'Clinical trial information' };
    
    document.getElementById('categoryTitle').textContent = header.title;
    document.getElementById('categoryDescription').textContent = header.description;
}

// Display study cards
function displayStudyCards(category) {
    const container = document.getElementById('studyCards');
    container.innerHTML = '';
    
    if (filteredStudies.length === 0) {
        showNoResults();
        return;
    }
    
    filteredStudies.forEach(study => {
        const card = createStudyCard(study, category);
        container.appendChild(card);
    });
    
    document.getElementById('noResults').style.display = 'none';
}

// Create individual study card
function createStudyCard(study, category) {
    const card = document.createElement('div');
    card.className = 'study-card';
    card.addEventListener('click', () => showStudyDetail(study));
    
    const title = study.study_characteristics?.title || 'Untitled Study';
    const year = study.study_characteristics?.publication_year || 'Unknown';
    const design = study.study_characteristics?.design || 'Unknown Design';
    const sampleSize = study.study_characteristics?.sample_size || 0;
    
    let categoryContent = '';
    
    switch (category) {
        case 'study_characteristics':
            categoryContent = createStudyCharacteristicsContent(study);
            break;
        case 'population':
            categoryContent = createPopulationContent(study);
            break;
        case 'intervention':
            categoryContent = createInterventionContent(study);
            break;
        case 'outcomes':
            categoryContent = createOutcomesContent(study);
            break;
        default:
            categoryContent = createGeneralContent(study);
    }
    
    card.innerHTML = `
        <div class="study-header">
            <h3 class="study-title">${title}</h3>
            <div class="study-meta">
                <span><i class="fas fa-calendar"></i> ${year}</span>
                <span><i class="fas fa-flask"></i> ${design}</span>
                <span><i class="fas fa-users"></i> n=${sampleSize}</span>
                <span><i class="fas fa-file"></i> ${study._sourceFile}</span>
            </div>
        </div>
        ${categoryContent}
    `;
    
    return card;
}

// Content creators for different categories
function createStudyCharacteristicsContent(study) {
    const chars = study.study_characteristics || {};
    const location = chars.geographic_location || 'Not specified';
    const followUp = study.follow_up_month || 'Not specified';
    
    return `
        <div class="study-details">
            <div class="detail-group">
                <div class="detail-label">Study Design</div>
                <div class="detail-value">${chars.design || 'Not specified'}</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Sample Size</div>
                <div class="detail-value">${chars.sample_size || 0} participants</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Location</div>
                <div class="detail-value">${location}</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Follow-up</div>
                <div class="detail-value">${followUp} months</div>
            </div>
        </div>
    `;
}

function createPopulationContent(study) {
    let populationData = {};
    
    if (typeof study.population === 'string') {
        try {
            populationData = JSON.parse(study.population);
        } catch (e) {
            populationData = { description: study.population };
        }
    } else if (study.population) {
        populationData = study.population;
    }
    
    const condition = populationData.condition || 'Not specified';
    const sampleSize = populationData.N || study.study_characteristics?.sample_size || 0;
    const ageMean = populationData.age_mean || 'Not specified';
    const description = populationData.name || populationData.description || 'No description available';
    
    return `
        <div class="study-details">
            <div class="detail-group">
                <div class="detail-label">Condition</div>
                <div class="detail-value">${condition}</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Sample Size</div>
                <div class="detail-value">${sampleSize} participants</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Mean Age</div>
                <div class="detail-value">${ageMean} years</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Population</div>
                <div class="detail-value">${description}</div>
            </div>
        </div>
    `;
}

function createInterventionContent(study) {
    let interventions = [];
    
    if (typeof study.intervention === 'string') {
        try {
            const parsed = JSON.parse(study.intervention);
            interventions = Object.values(parsed);
        } catch (e) {
            interventions = [{ treatment: study.intervention }];
        }
    } else if (study.intervention) {
        interventions = Object.values(study.intervention);
    }
    
    if (interventions.length === 0) {
        return '<p style="color: #64748b; font-style: italic;">No intervention data available</p>';
    }
    
    // Get the first intervention for display
    const intervention = interventions[0];
    const treatment = intervention.treatment || 'Not specified';
    const dose = intervention.dose || 'Not specified';
    const frequency = intervention.freq || 'Not specified';
    const duration = intervention.duration_weeks ? `${intervention.duration_weeks} weeks` : 'Not specified';
    
    return `
        <div class="study-details">
            <div class="detail-group">
                <div class="detail-label">Treatment</div>
                <div class="detail-value">${treatment}</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Dose</div>
                <div class="detail-value">${dose}</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Frequency</div>
                <div class="detail-value">${frequency}</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Duration</div>
                <div class="detail-value">${duration}</div>
            </div>
        </div>
    `;
}

function createOutcomesContent(study) {
    let primaryOutcomes = [];
    
    if (typeof study.primary_outcomes === 'string') {
        try {
            const parsed = JSON.parse(study.primary_outcomes);
            primaryOutcomes = Object.values(parsed);
        } catch (e) {
            primaryOutcomes = [];
        }
    } else if (study.primary_outcomes) {
        primaryOutcomes = Object.values(study.primary_outcomes);
    }
    
    if (primaryOutcomes.length === 0) {
        return '<p style="color: #64748b; font-style: italic;">No primary outcomes data available</p>';
    }
    
    // Get first few outcomes for display
    const displayOutcomes = primaryOutcomes.slice(0, 4);
    
    return `
        <div class="study-details">
            ${displayOutcomes.map(outcome => `
                <div class="detail-group">
                    <div class="detail-label">${outcome.name || 'Outcome'}</div>
                    <div class="detail-value">${outcome.unit ? `Measured in ${outcome.unit}` : 'Primary outcome measure'}</div>
                </div>
            `).join('')}
        </div>
    `;
}

function createGeneralContent(study) {
    const chars = study.study_characteristics || {};
    
    return `
        <div class="study-details">
            <div class="detail-group">
                <div class="detail-label">Design</div>
                <div class="detail-value">${chars.design || 'Not specified'}</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Sample Size</div>
                <div class="detail-value">${chars.sample_size || 0}</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Location</div>
                <div class="detail-value">${chars.geographic_location || 'Not specified'}</div>
            </div>
            <div class="detail-group">
                <div class="detail-label">Year</div>
                <div class="detail-value">${chars.publication_year || 'Unknown'}</div>
            </div>
        </div>
    `;
}

// Filters
function applyFilters() {
    const searchTerm = document.getElementById('searchInput').value.toLowerCase();
    const yearFilter = document.getElementById('yearFilter').value;
    const designFilter = document.getElementById('designFilter').value.toLowerCase();
    const conditionFilter = document.getElementById('conditionFilter').value.toLowerCase();
    
    filteredStudies = allStudies.filter(study => {
        // Search filter
        const searchableText = JSON.stringify(study).toLowerCase();
        const matchesSearch = !searchTerm || searchableText.includes(searchTerm);
        
        // Year filter
        const studyYear = study.study_characteristics?.publication_year?.toString();
        const matchesYear = !yearFilter || studyYear === yearFilter;
        
        // Design filter
        const studyDesign = study.study_characteristics?.design?.toLowerCase() || '';
        const matchesDesign = !designFilter || studyDesign.includes(designFilter);
        
        // Condition filter
        let studyCondition = '';
        const pop = study.population;
        if (typeof pop === 'string') {
            try {
                const parsed = JSON.parse(pop);
                studyCondition = (parsed.condition || '').toLowerCase();
            } catch {
                studyCondition = '';
            }
        } else if (pop?.condition) {
            studyCondition = pop.condition.toLowerCase();
        }
        const matchesCondition = !conditionFilter || studyCondition.includes(conditionFilter);
        
        return matchesSearch && matchesYear && matchesDesign && matchesCondition;
    });
    
    // Update display based on current category
    if (currentCategory === 'overview') {
        updateOverviewStats();
        createCharts();
    } else {
        displayStudyCards(currentCategory);
    }
}

function clearAllFilters() {
    document.getElementById('searchInput').value = '';
    document.getElementById('yearFilter').value = '';
    document.getElementById('designFilter').value = '';
    document.getElementById('conditionFilter').value = '';
    
    filteredStudies = [...allStudies];
    applyFilters();
}

// Modal functionality
function showStudyDetail(study) {
    const modal = document.getElementById('studyModal');
    const modalContent = document.getElementById('modalContent');
    const modalTitle = document.getElementById('modalTitle');
    
    modalTitle.textContent = study.study_characteristics?.title || 'Study Details';
    modalContent.innerHTML = createDetailedStudyView(study);
    
    modal.classList.add('active');
}

function closeModal() {
    document.getElementById('studyModal').classList.remove('active');
}

function createDetailedStudyView(study) {
    const sections = [];
    
    // Study Characteristics
    if (study.study_characteristics) {
        sections.push(createModalSection('Study Characteristics', formatStudyCharacteristics(study.study_characteristics)));
    }
    
    // Population
    if (study.population) {
        sections.push(createModalSection('Population', formatPopulation(study.population)));
    }
    
    // Intervention
    if (study.intervention) {
        sections.push(createModalSection('Intervention', formatIntervention(study.intervention)));
    }
    
    // Primary Outcomes
    if (study.primary_outcomes) {
        sections.push(createModalSection('Primary Outcomes', formatOutcomes(study.primary_outcomes)));
    }
    
    // Secondary Outcomes
    if (study.secondary_outcomes) {
        sections.push(createModalSection('Secondary Outcomes', formatOutcomes(study.secondary_outcomes)));
    }
    
    // Source file info
    sections.push(createModalSection('File Information', `
        <div><strong>Source File:</strong> ${study._sourceFile}</div>
        <div><strong>Loaded At:</strong> ${study._loadedAt ? new Date(study._loadedAt).toLocaleString() : 'Unknown'}</div>
    `));
    
    return sections.join('');
}

function createModalSection(title, content) {
    return `
        <div style="margin-bottom: 2rem;">
            <h3 style="color: #1e293b; font-size: 1.125rem; font-weight: 600; margin-bottom: 1rem; padding-bottom: 0.5rem; border-bottom: 2px solid #e2e8f0;">
                ${title}
            </h3>
            <div style="color: #374151;">
                ${content}
            </div>
        </div>
    `;
}

function formatStudyCharacteristics(chars) {
    return `
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 1rem;">
            <div><strong>Title:</strong> ${chars.title || 'Not specified'}</div>
            <div><strong>Design:</strong> ${chars.design || 'Not specified'}</div>
            <div><strong>Sample Size:</strong> ${chars.sample_size || 0} participants</div>
            <div><strong>Publication Year:</strong> ${chars.publication_year || 'Unknown'}</div>
            <div><strong>Location:</strong> ${chars.geographic_location || 'Not specified'}</div>
            <div><strong>Follow-up Duration:</strong> ${chars.follow_up_duration_month || 'Not specified'} months</div>
        </div>
    `;
}

function formatPopulation(population) {
    let popData = {};
    
    if (typeof population === 'string') {
        try {
            popData = JSON.parse(population);
        } catch (e) {
            return `<p>${population}</p>`;
        }
    } else {
        popData = population;
    }
    
    return `
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 1rem;">
            <div><strong>Population:</strong> ${popData.name || 'Not specified'}</div>
            <div><strong>Condition:</strong> ${popData.condition || 'Not specified'}</div>
            <div><strong>Sample Size:</strong> ${popData.N || 0} participants</div>
            <div><strong>Mean Age:</strong> ${popData.age_mean || 'Not specified'} years</div>
            <div><strong>Male Ratio:</strong> ${popData.sex_ratio_male ? (popData.sex_ratio_male * 100).toFixed(1) + '%' : 'Not specified'}</div>
        </div>
    `;
}

function formatIntervention(intervention) {
    let interventions = [];
    
    if (typeof intervention === 'string') {
        try {
            const parsed = JSON.parse(intervention);
            interventions = Object.values(parsed);
        } catch (e) {
            return `<p>${intervention}</p>`;
        }
    } else {
        interventions = Object.values(intervention);
    }
    
    return interventions.map((int, index) => `
        <div style="background: #f8fafc; padding: 1rem; border-radius: 0.5rem; margin-bottom: 1rem;">
            <h4 style="color: #3b82f6; margin-bottom: 0.5rem;">Group: ${int.group || `Intervention ${index + 1}`}</h4>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.5rem;">
                <div><strong>Treatment:</strong> ${int.treatment || 'Not specified'}</div>
                <div><strong>Dose:</strong> ${int.dose || 'Not specified'}</div>
                <div><strong>Frequency:</strong> ${int.freq || 'Not specified'}</div>
                <div><strong>Duration:</strong> ${int.duration_weeks ? int.duration_weeks + ' weeks' : 'Not specified'}</div>
            </div>
        </div>
    `).join('');
}

function formatOutcomes(outcomes) {
    let outcomeData = [];
    
    if (typeof outcomes === 'string') {
        try {
            const parsed = JSON.parse(outcomes);
            outcomeData = Object.values(parsed);
        } catch (e) {
            return `<p>${outcomes}</p>`;
        }
    } else {
        outcomeData = Object.values(outcomes);
    }
    
    return outcomeData.map((outcome, index) => `
        <div style="background: #f8fafc; padding: 1rem; border-radius: 0.5rem; margin-bottom: 1rem;">
            <h4 style="color: #3b82f6; margin-bottom: 0.5rem;">${outcome.name || `Outcome ${index + 1}`}</h4>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.5rem;">
                <div><strong>Type:</strong> ${outcome.outcome_type || 'Not specified'}</div>
                <div><strong>Time Point:</strong> ${outcome.time_point || 'Not specified'}</div>
                <div><strong>Unit:</strong> ${outcome.unit || 'Not specified'}</div>
                ${outcome.group_results ? '<div style="grid-column: 1/-1;"><strong>Results:</strong> ' + formatGroupResults(outcome.group_results) + '</div>' : ''}
            </div>
        </div>
    `).join('');
}

function formatGroupResults(groupResults) {
    if (typeof groupResults === 'object') {
        return Object.values(groupResults).map(result => 
            `${result.group || 'Group'}: ${result.value || 'N/A'}`
        ).join(', ');
    }
    return 'Not available';
}

// Utility functions
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

function showLoading(show) {
    document.getElementById('loading').style.display = show ? 'block' : 'none';
}

function showError(message) {
    const loading = document.getElementById('loading');
    loading.innerHTML = `
        <div style="text-align: center; color: #dc2626;">
            <i class="fas fa-exclamation-circle" style="font-size: 3rem; margin-bottom: 1rem;"></i>
            <h3>Error Loading Data</h3>
            <p>${message}</p>
            <p style="margin-top: 1rem; font-size: 0.875rem; color: #64748b;">
                Make sure to run <code style="background: #f1f5f9; padding: 0.25rem 0.5rem; border-radius: 0.25rem;">python generate_manifest.py</code> first
            </p>
        </div>
    `;
}

function showNoResults() {
    document.getElementById('noResults').style.display = 'block';
}