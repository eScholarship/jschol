// ##### PDF View Component ##### //

import React from 'react'
import ScrollingAnchorComp from "../components/ScrollingAnchorComp.jsx"
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/esm/Page/AnnotationLayer.css';
import 'react-pdf/dist/esm/Page/TextLayer.css';
import Spinner from '../components/Spinner.jsx';
import { trackEvent } from '../MatomoTracker.jsx'


// TODO:
// use worker shipped with react-pdf: https://www.npmjs.com/package/react-pdf#configure-pdfjs-worker
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.js`;

// only fetch the byte ranges needed for rendered pages instead of downloading the whole file
// defined once so <Document> doesn't reload on re-render
const PDF_OPTIONS = { disableAutoFetch: true, disableStream: true }

// how far outside the viewport (above/below) pages are kept rendered
const RENDER_MARGIN = "200% 0px"

// a line across the middle of the viewport, the page crossing it is the one being read
const READING_LINE = "-50% 0px -50% 0px"

// report a reader as engaged once they reach ENGAGED_PERCENT or ENGAGED_PAGE (whichever comes first)
const ENGAGED_PERCENT = 20
const ENGAGED_PAGE = 10
const MIN_TRACKED_PAGES = 5

class PdfViewComp extends React.Component {
  pageRefs = []
  engagedTracked = false  // event already sent for this PDF

  state = {
    numPages: null,
    pageRatio: null, // height/width of the first page, used to size placeholders
    visiblePages: new Set(), // indexes of pages near the viewport, the only ones rendered
  }

  componentDidMount() {
    // lazy load pages, otherwise large PDFs create a canvas per page and exhaust memory
    this.observer = new IntersectionObserver(entries => {
      const visiblePages = new Set(this.state.visiblePages)
      entries.forEach(({ target, isIntersecting }) => {
        const index = Number(target.dataset.index)
        isIntersecting ? visiblePages.add(index) : visiblePages.delete(index)
      })
      this.setState({ visiblePages })
    }, { rootMargin: RENDER_MARGIN })

    // separate from the render observer since that can fire before a page is on screen
    this.depthObserver = new IntersectionObserver(entries => {
      entries.forEach(({ target, isIntersecting }) => {
        if (isIntersecting) this.trackEngagement(Number(target.dataset.index) + 1)
      })
    }, { rootMargin: READING_LINE })
  }

  trackEngagement = pageNumber => {
    const { numPages } = this.state
    if (this.engagedTracked || numPages <= MIN_TRACKED_PAGES) return
    if (pageNumber / numPages * 100 < ENGAGED_PERCENT && pageNumber < ENGAGED_PAGE) return
    this.engagedTracked = true
    // item id as the name so per-item counts land in Matomo's aggregated reports
    trackEvent("PDF Viewer", `Scrolled ${ENGAGED_PERCENT}% or past page ${ENGAGED_PAGE}`, this.props.id, numPages)
  }

  onLoadSuccess = pdf => {
    this.engagedTracked = false
    pdf.getPage(1).then(page => {
      const { width, height } = page.getViewport({ scale: 1 })
      // ensure that scrolling happens AFTER document has loaded
      this.setState({ numPages: pdf.numPages, pageRatio: height / width }, () => {
        this.scrollToPageNum()
      })
    })
  }

  // respond to pageNum updates coming from parent props (user clicks toc item or hash changes)
  componentDidUpdate(prevProps) {
    if (prevProps.pageNum !== this.props.pageNum) {
      this.scrollToPageNum()
    }
  }

  scrollToPageNum = () => {
    if (this.scrollTimeout) clearTimeout(this.scrollTimeout)
  
    const pageRef = this.pageRefs?.[this.props.pageNum - 1]
    if (pageRef) {
      this.scrollTimeout = setTimeout(() => {
        pageRef.scrollIntoView()
      }, 200)
    }
  }
  
  componentWillUnmount() {
    if (this.scrollTimeout) clearTimeout(this.scrollTimeout)
    this.observer?.disconnect()
    this.depthObserver?.disconnect()
  }

  setPageRef = (index, el) => {
    this.pageRefs[index] = el
    if (el) {
      this.observer?.observe(el)
      this.depthObserver?.observe(el)
    }
  }
  

  renderViewLink = (viewUrl, className, label) => (
    <a
      href={viewUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={this.props.download_restricted ? e => { 
        e.preventDefault()
        alert(`Download restricted until ${this.props.download_restricted}`)
      } : undefined}
    >
      {label}
    </a>
  )

  // Make a best effort to avoid re-initting pdf.js, which loses page context
  shouldComponentUpdate(nextProps, nextState) {
    return (
      this.props.url !== nextProps.url ||
      // we want the component to re-render if there's state changes (numPages, visiblePages)
      this.state !== nextState ||
      this.props.containerWidth !== nextProps.containerWidth ||
      this.props.pageNum !== nextProps.pageNum
    )
  }

  render() {
    const { numPages, pageRatio, visiblePages } = this.state
    const { url, content_key, preview_key, viewerRef, containerWidth } = this.props
    const separator = url.indexOf("?") >= 0 ? "&" : "?"

    const fileUrl =
      url.replace(".pdf", `_noSplash_${content_key}.pdf`) +
      (preview_key ? `${separator}preview_key=${preview_key}` : "")

    const downloadUrl = 
      `${url}${preview_key ? `${separator}preview_key=${preview_key}` : ""}`

    const viewUrl = `${url}${separator}v=lg${preview_key ? `&preview_key=${preview_key}` : ""}`

    return (
      <details className="c-togglecontent" open>
        <ScrollingAnchorComp name="article_main" />
        <summary>Main Content</summary>
        <div className="c-pdfview">
          {this.renderViewLink(viewUrl, "c-pdfview__button-download", "Download PDF to View")}
          {this.renderViewLink(viewUrl, "c-pdfview__button-view", "Open PDF in new tab")}
        </div>

        {!this.props.download_restricted && (
          <div className="c-pdfview__accessibility">
            For improved accessibility of PDF content,{" "}
            <a href={downloadUrl}>download the file</a> to your device.
          </div>
        )}

        <div className="c-pdfview__viewer" ref={viewerRef}>
          <Document 
            file={fileUrl}
            options={PDF_OPTIONS}
            onLoadSuccess={this.onLoadSuccess}
            loading={<Spinner />}
            error={<b>Failed to load PDF file. If you recently published or updated this item, please wait up to 30 minutes for the PDF to appear here.</b>}
          >
            {Array.from(new Array(numPages), (_el, index) => (
              <div
                key={`page_${index + 1}`}
                className="c-pdfview__page"
                data-index={index}
                ref={el => this.setPageRef(index, el)}
                // reserve space (including while a page is still loading) so scroll positions stay stable
                style={{ minHeight: containerWidth * pageRatio }}
              >
                {visiblePages.has(index) && (
                  <Page
                    pageNumber={index + 1}
                    width={containerWidth} // resize observed width
                  />
                )}
              </div>
            ))}
          </Document>
        </div>
      </details>
    )
  }
}

export default PdfViewComp;
